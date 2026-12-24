import { isListed } from '@/lib/projectState';
import { overlapHours } from '@/lib/geo';
import type { Project, Role, User } from '@/types';
import type { Application } from '@/types';

const DAY = 86_400_000;
const days = (iso: string) => (Date.now() - new Date(iso).getTime()) / DAY;
const norm = (s: string) => s.trim().toLowerCase();

/** "Trending": recent updates and new people, with a nudge for team size. Dormant projects never trend. */
export function trendingScore(p: Project): number {
  if (p.lifecycle === 'dormant') return -1;
  const updates14 = p.updates.filter((u) => days(u.createdAt) <= 14).length;
  const joined14 = p.team.filter((t) => t.userId !== p.ownerId && days(t.joinedAt) <= 14).length;
  const shipped = p.milestones.filter((m) => m.done).length;
  return updates14 * 3 + joined14 * 4 + p.team.length + shipped * 0.5 + (p.recruiting ? 1 : 0);
}

/** Projects like this one: same category and tech first. */
export function similarProjects(p: Project, all: Project[], limit = 3): Project[] {
  const tech = new Set(p.techStack.map(norm));
  return all
    .filter((x) => x.id !== p.id && x.lifecycle === 'active' && isListed(x))
    .map((x) => ({
      x,
      s: (x.category === p.category ? 3 : 0) + x.techStack.filter((t) => tech.has(norm(t))).length * 2 + (x.country && x.country === p.country ? 1 : 0) + (x.stage === p.stage ? 0.5 : 0),
    }))
    .filter((r) => r.s >= 3)
    .sort((a, b) => b.s - a.s || b.x.lastActivityAt.localeCompare(a.x.lastActivityAt))
    .slice(0, limit)
    .map((r) => r.x);
}

export interface Suggested { user: User; matched: string[]; role?: Role; score: number }

/** For owners: people who aren't on the team (or already applied) whose skills fit an open role. */
/**
 * `affinity` (optional): pgvector similarity of each person's profile to this project, rescaled 0–1 (teammate_affinity, 042).
 * It adds up to 4 points, so meaning can lift a skills match but never replaces one: nobody without a matching skill is suggested.
 */
export function suggestTeammates(p: Project, users: User[], apps: Application[], limit = 3, affinity?: Map<string, number>): Suggested[] {
  const open = p.roles.filter((r) => !r.filled);
  if (!open.length) return [];
  const onTeam = new Set(p.team.map((t) => t.userId));
  const applied = new Set(apps.filter((a) => a.projectId === p.id).map((a) => a.applicantId));
  const out: Suggested[] = [];
  for (const u of users) {
    if (onTeam.has(u.id) || applied.has(u.id) || !u.skills.length) continue;
    const have = new Set(u.skills.map(norm));
    let best: Suggested | null = null;
    for (const r of open) {
      const wanted = r.skills.length ? r.skills : p.techStack;
      const matched = wanted.filter((w) => have.has(norm(w)));
      if (!matched.length) continue;
      const score = (matched.length / Math.max(1, wanted.length)) * 10 + (u.weeklyHours >= r.hoursPerWeek ? 2 : 0) + (u.languages.some((l) => p.languages.includes(l)) ? 1 : 0) + (affinity?.get(u.id) ?? 0) * 4;
      if (!best || score > best.score) best = { user: u, matched, role: r, score };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Can this person realistically take a role here? Compares their weekly hours with the smallest open role
 * and (when both sides have a time zone) how many working hours the two days share.
 */
export function fitFor(p: Project, me: User, owner?: User): { text: string } | null {
  const open = p.roles.filter((r) => !r.filled);
  if (!open.length || !p.recruiting || p.lifecycle !== 'active') return null;
  if (p.ownerId === me.id || p.team.some((t) => t.userId === me.id)) return null;
  const minHours = Math.min(...open.map((r) => r.hoursPerWeek));
  if (me.weeklyHours < minHours) return null;
  const overlap = overlapHours(me.timezone, owner?.timezone);
  if (overlap !== null && overlap < 3 && !(p.isRemote && p.roles.every((r) => r.workMode === 'remote'))) return null;
  const parts = [`${minHours}h/wk`];
  if (overlap !== null) parts.push(overlap >= 3 ? `${overlap}h overlap` : 'async');
  return { text: `Fits your week · ${parts.join(' · ')}` };
}

/** Consecutive weeks (ending this week or last) in which the user posted at least one update. */
export function updateStreak(dates: string[]): number {
  const weekOf = (d: Date) => Math.floor((d.getTime() - new Date(2020, 0, 6).getTime()) / (7 * 86_400_000)); // Monday-based
  const weeks = new Set(dates.map((x) => weekOf(new Date(x))));
  let w = weekOf(new Date());
  if (!weeks.has(w)) w -= 1; // a quiet start to this week doesn't break the streak yet
  let n = 0;
  while (weeks.has(w)) { n += 1; w -= 1; }
  return n;
}
