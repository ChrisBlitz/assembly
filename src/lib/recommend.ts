import { isListed } from '@/lib/projectState';
import { updateStreak } from '@/lib/discovery';
import { projectHealth } from '@/lib/health';
import { momentum } from '@/lib/momentum';
import { buildIndex, semanticMatch, skillCoverage, type SemanticIndex } from '@/lib/semantic';
import type { Application, ExperienceLevel, Project, Stage, User } from '@/types';
import { SCORING_WEIGHTS } from '@/lib/scoringConfig';

/**
 * Content-based matching. Two separate things, on purpose:
 *
 *  • MATCH (the % people see): how well a project fits YOUR PROFILE, from your skills, interests, headline/bio/past work,
 *    weekly hours and experience. Nothing else moves it: not the date, not how new or busy the project is, not what you opened.
 *    It is a share of the signals that can actually be compared: if you haven't added interests, or a project lists no tech,
 *    those signals are left out instead of counting as a zero. Same input, same number, every day.
 *
 *  • ORDER (the feed): projects you can join first, then strictly by match. Activity, freshness, what you saved or applied to,
 *    and what you've already seen only order projects with the same %, so a lower % never sits above a higher one.
 */

// The weights live in lib/scoringConfig.ts, with the version recorded on every impression.
const W = SCORING_WEIGHTS;
const LEVEL: Record<ExperienceLevel, number> = { Beginner: 0, Intermediate: 1, Advanced: 2, Any: 1 };
const STAGE_PREF: Record<ExperienceLevel, Record<Stage, number>> = {
  Beginner:     { live: 1, building: 0.8, idea: 0.4 },
  Intermediate: { live: 0.8, building: 1, idea: 0.6 },
  Advanced:     { live: 0.6, building: 1, idea: 1 },
  Any:          { live: 0.8, building: 1, idea: 0.6 },
};

const norm = (s: string) => s.trim().toLowerCase();

export interface Recommendation {
  /** 0–100 match with your profile (−1 for projects the user already owns / is on). Deterministic. */
  score: number;
  /** Ordering key: the match plus small nudges (activity, freshness, behaviour). Never shown. */
  raw: number;
  /** 0 = you can join · 1 = you applied to every open role · 2 = no open roles, or no progress for 30 days · 3 = dormant. Lower comes first. */
  tier: number;
  /** Short, human-readable explanations, best first. */
  reasons: string[];
  /** How much each signal contributed (for "why it fits": weight = its maximum, earned = what you got). Read-only; the score is unchanged. */
  signals?: { weight: number; earned: number }[];
}

/** True when the profile has enough signal for personalised ranking. */
export const hasProfileSignal = (u: Pick<User, 'skills' | 'interests'> & Partial<Pick<User, 'bio' | 'headline'>>) =>
  u.skills.length > 0 || u.interests.length > 0 || !!u.bio?.trim() || !!u.headline?.trim();

/** What the user has actually done — a stronger hint of excitement than a stated interest. */
export interface Signals {
  /** Projects the user saved, applied to, or opened — with how. Strongest first. */
  liked?: { project: Project; how: 'applied' | 'saved' | 'viewed' }[];
  /** Ids the user already opened (deprioritised so the feed feels new). */
  seen?: Set<string>;
  /** Changes once a day → near-equal projects rotate daily. */
  dayKey?: number;
  /** Built once per ranking by rankProjects; scoring a single project builds a tiny one itself. */
  index?: SemanticIndex;
  /**
   * pgvector similarity between this person and each project (0–1, already rescaled). When present (the "embedding"
   * A/B variant, see lib/recSignals.ts), it replaces the word-similarity signal; every other signal is unchanged.
   */
  affinity?: Map<string, number>;
}

const DAY_MS = 86_400_000;
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} & ${xs[xs.length - 1]}`);

interface Reason { text: string; priority: number }

export function scoreProject(p: Project, me: User, myApps: Application[], signals: Signals = {}): Recommendation {
  if (p.ownerId === me.id || p.team.some((t) => t.userId === me.id)) return { score: -1, raw: -1, tier: 9, reasons: [] };

  const interests = new Set(me.interests.map(norm));
  const openRoles = p.roles.filter((r) => !r.filled);
  const reasons: Reason[] = [];
  const why = (priority: number, text: string) => reasons.push({ priority, text });
  let earned = 0, possible = 0;
  const parts: { weight: number; earned: number }[] = [];
  const signal = (weight: number, value: number) => { possible += weight; const e = weight * Math.max(0, Math.min(1, value)); earned += e; parts.push({ weight, earned: e }); };

  // 1) Skills vs. the open role that fits you best. A related skill (Next.js for a React role) counts at 0.6.
  //    Full projects are compared against all their roles, so the % still says how well you'd have fit.
  const roles = openRoles.length ? openRoles : p.roles;
  let bestRole: { ratio: number; exact: string[]; related: { have: string; need: string }[]; wantedN: number; title: string; hours: number } | null = null;
  for (const r of roles) {
    const wanted = r.skills.length ? r.skills : p.techStack; // role has no skill list → use the stack
    if (!wanted.length) continue;
    const c = skillCoverage(me.skills, wanted);
    if (!bestRole || c.ratio > bestRole.ratio) bestRole = { ratio: c.ratio, exact: c.exact, related: c.related, wantedN: wanted.length, title: r.title, hours: r.hoursPerWeek };
  }
  if (me.skills.length && bestRole) {
    signal(W.roleSkills, bestRole.ratio);
    if (bestRole.exact.length === bestRole.wantedN) why(1, `You have every skill for ${bestRole.title}`);
    else if (bestRole.exact.length) why(1, `${bestRole.title} needs your ${list(bestRole.exact.slice(0, 2))}`);
    else if (bestRole.related.length) why(2, `Your ${bestRole.related[0].have} experience carries over to ${bestRole.related[0].need}`);
  }

  // 2) Category vs. interests (only when you've picked interests).
  if (interests.size) {
    const hit = interests.has(norm(p.category));
    signal(W.interests, hit ? 1 : 0);
    if (hit) why(3, `Matches your interest in ${p.category}`);
  }

  // 3) Tech stack overlap (related counts; the first four matches are enough, so a huge stack can't drown a good fit).
  if (me.skills.length && p.techStack.length) {
    const stack = skillCoverage(me.skills, p.techStack);
    signal(W.tech, (stack.ratio * p.techStack.length) / Math.min(4, p.techStack.length));
    if (stack.exact.length && !bestRole?.exact.length) why(3, `Built with ${list(stack.exact.slice(0, 2))}, which you know`);
  }

  // 4) Reads like you: your headline, bio, skills, interests and past work against the project's pitch, problem, scope and roles.
  const embedded = signals.affinity?.get(p.id);
  if (embedded !== undefined) {
    signal(W.semantic, embedded);
    if (embedded >= 0.5) why(3, 'Close in meaning to your profile');
  } else if (hasProfileSignal(me) || (me.pastProjects?.length ?? 0) > 0) {
    const sem = semanticMatch(p, me, signals.index ?? buildIndex([p]));
    signal(W.semantic, sem.score);
    if (sem.score >= 0.3 && sem.terms.length) why(3, `Close to your profile: ${list(sem.terms.slice(0, 2))}`);
  }

  // 5) Availability: can you give the hours the role you'd fill asks for? (≥ the ask → full, half or less → none)
  const required = bestRole?.hours || (openRoles.length ? Math.min(...openRoles.map((r) => r.hoursPerWeek)) : p.weeklyHours) || 0;
  if (required > 0 && me.weeklyHours > 0) {
    const ratio = me.weeklyHours / required;
    signal(W.availability, (ratio - 0.5) / 0.5);
    if (ratio >= 1 && openRoles.length) why(6, `Roles need ${required}h/week — you have ${me.weeklyHours}h`);
  }

  // 6) Level fit (skipped when either side is "Any": nothing to compare).
  if (me.experience !== 'Any' && p.experience !== 'Any') {
    const diff = LEVEL[me.experience] - LEVEL[p.experience]; // + = you're above the ask
    signal(W.levelFit, diff === 0 ? 1 : diff > 0 ? 0.7 : diff === -1 ? 0.4 : 0);
  }
  if (me.experience === 'Beginner' && p.experience === 'Beginner') why(2, 'Beginner friendly — a good first project');
  else if (me.experience === 'Beginner' && p.experience === 'Any') why(6, 'Open to all levels');
  else if (me.experience === 'Advanced' && p.experience === 'Advanced') why(4, 'Advanced project — matches your level');
  else if (me.experience === 'Intermediate' && p.experience === 'Intermediate') why(6, 'Pitched at your level');

  const match = possible > 0 ? (100 * earned) / possible : 0;

  // ───────────── Ordering nudges (never part of the %) ─────────────
  let nudge = 0;
  const lvl = momentum(p).level;
  nudge += lvl === 'hot' ? 1.5 : lvl === 'steady' ? 0.8 : 0;
  nudge += STAGE_PREF[me.experience][p.stage] - 0.8;   // −0.4…+0.2: beginners lean to live projects, advanced to early ones
  const streak = p.lifecycle === 'dormant' ? 0 : updateStreak(p.updates.map((u) => u.createdAt));
  nudge += streak >= 3 ? 1.5 : streak === 2 ? 1 : streak === 1 ? 0.4 : 0;
  if (streak >= 3) why(5, `Ships weekly — updates ${streak} weeks running`);
  else if (lvl === 'hot') why(5, 'Active team — posted this week');

  // Behaviour: projects like the ones you saved, applied to, or opened.
  const liked = (signals.liked ?? []).filter((l) => l.project.id !== p.id);
  if (liked.length) {
    const mine = new Set(p.techStack.map(norm));
    let best = { pts: 0, name: '', how: 'saved' as 'applied' | 'saved' | 'viewed' };
    for (const l of liked) {
      const sameCat = l.project.category === p.category ? 1 : 0;
      const shared = l.project.techStack.filter((t) => mine.has(norm(t))).length;
      const pts = (5 * sameCat + 3 * Math.min(1, shared / 3)) * (l.how === 'viewed' ? 0.5 : 1);
      if (pts > best.pts) best = { pts, name: l.project.name, how: l.how };
    }
    nudge += Math.min(2, best.pts / 4);
    if (best.pts >= 4) why(2, `Similar to ${best.name}, which you ${best.how === 'viewed' ? 'looked at' : best.how}`);
  }

  const ageDays = (Date.now() - new Date(p.createdAt).getTime()) / DAY_MS;
  nudge += ageDays <= 7 ? 1 : 0;
  if (ageDays <= 7) why(7, 'New this week');
  if (signals.seen?.has(p.id)) nudge -= 1.5;   // already opened: a little lower among equals, so the feed keeps surfacing new things

  // Can you actually join, and is anyone still working on it? (No real progress for 30 days counts as abandoned, see lib/health.ts.)
  const abandoned = projectHealth(p).status === 'inactive';
  const tier = p.lifecycle === 'dormant' ? 3 : openRoles.length === 0 || abandoned ? 2 : openRoles.every((r) => myApps.some((a) => a.roleId === r.id)) ? 1 : 0;

  // Two reasons: the best "why it fits YOU" (priority 1–4) and the best "why the TEAM is worth joining" (5–7).
  const sorted = reasons.sort((a, b) => a.priority - b.priority);
  const fit = sorted.filter((r) => r.priority <= 4);
  const team = sorted.filter((r) => r.priority >= 5);
  const top = [fit[0], team[0] ?? fit[1]].filter(Boolean).map((r) => r.text);
  const score = Math.round(Math.max(0, Math.min(100, match)));
  return { score, raw: Math.max(0, match + nudge - tier * 1000), tier, reasons: top, signals: parts };
}

export type MatchLabel = 'Great match' | 'Good match' | null;
export const matchLabel = (score: number): MatchLabel => (score >= 70 ? 'Great match' : score >= 50 ? 'Good match' : null);

/**
 * Score every project and order them: projects you can join first; then by the match % (strictly); at the same % by the nudges;
 * then a stable daily shuffle among exact equals so identical projects don't always lead; then the most recently active.
 */
export function rankProjects(allProjects: Project[], me: User, applications: Application[], signals: Signals = {}) {
  const projects = allProjects.filter(isListed);   // drafts and archived projects are never recommended
  const myApps = applications.filter((a) => a.applicantId === me.id);
  const scores = new Map<string, Recommendation>();
  const withIndex: Signals = { ...signals, index: signals.index ?? buildIndex(projects) };
  for (const p of projects) scores.set(p.id, scoreProject(p, me, myApps, withIndex));

  const day = signals.dayKey;
  const order = [...projects].sort((a, b) => {
    const x = scores.get(a.id)!, y = scores.get(b.id)!;
    if (x.tier !== y.tier) return x.tier - y.tier;
    if (y.score !== x.score) return y.score - x.score;   // the % you see always decides: a higher match is never below a lower one
    const nx = x.raw - x.score + x.tier * 1000, ny = y.raw - y.score + y.tier * 1000;   // equal %: activity, freshness and your history decide
    if (Math.abs(ny - nx) > 0.01) return ny - nx;
    if (day !== undefined) { const d = (hash(`${b.id}:${day}`) % 97) - (hash(`${a.id}:${day}`) % 97); if (d) return d; }
    return b.lastActivityAt.localeCompare(a.lastActivityAt);
  });
  return { scores, order };
}
