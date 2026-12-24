import { overlapHours } from '@/lib/geo';
import { skillMatch } from '@/lib/match';
import type { ExperienceLevel, Project, Role, User } from '@/types';

/**
 * "Would we work well together?" — a handful of plain-language observations, never a number.
 * Built only from what people chose to put on their profile, so it can start a conversation but not replace one.
 * No popularity, follower or engagement signals are used anywhere.
 */
export type FitTone = 'good' | 'neutral' | 'note';
export interface FitPoint { key: string; text: string; tone: FitTone }
export interface TeamFit { headline: string; points: FitPoint[] }

type Area = 'frontend' | 'backend' | 'mobile' | 'AI / ML' | 'systems' | 'design';
const AREA_WORDS: Record<Area, string[]> = {
  frontend: ['react', 'javascript', 'typescript', 'html', 'css', 'vue', 'svelte', 'next.js', 'tailwind'],
  backend: ['node.js', 'node', 'python', 'go', 'java', 'sql', 'postgresql', 'fastapi', 'django', 'rust', 'graphql', 'supabase', 'api'],
  mobile: ['react native', 'swift', 'swiftui', 'kotlin', 'ios', 'android', 'flutter', 'expo'],
  'AI / ML': ['machine learning', 'pytorch', 'tensorflow', 'ml', 'data science', 'nlp', 'computer vision'],
  systems: ['c', 'c++', 'rust'],
  design: ['figma', 'ux', 'ui design', 'design'],
};
export function areasOf(skills: string[]): Set<Area> {
  const have = new Set(skills.map((s) => s.trim().toLowerCase()));
  const out = new Set<Area>();
  (Object.keys(AREA_WORDS) as Area[]).forEach((a) => { if (AREA_WORDS[a].some((w) => have.has(w))) out.add(a); });
  return out;
}
const LEVEL: Record<ExperienceLevel, number> = { Beginner: 0, Intermediate: 1, Advanced: 2, Any: 1 };
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * `self` = the viewer is evaluating their own fit ("You…"); otherwise it's an owner looking at someone ("They…").
 * Verbs are the same for both, so only the pronoun changes.
 */
export function teamFit(person: User, project: Project, ctx: { team: User[]; role?: Role; self: boolean }): TeamFit {
  const { team, role, self } = ctx;
  const You = self ? 'You' : 'They', your = self ? 'your' : 'their', yourLower = self ? 'you' : 'they';
  const others = team.filter((t) => t.id !== person.id);
  const points: FitPoint[] = [];
  const add = (key: string, text: string, tone: FitTone) => points.push({ key, text, tone });

  // 1 · skills for the role (or the project's stack)
  const m = skillMatch(person, role, project);
  if (m && m.total > 0) {
    const missing = (role?.skills.length ? role.skills : project.techStack).filter((s) => !m.matched.includes(s));
    if (m.ratio >= 0.6) add('skills', `${You} know ${list(m.matched.slice(0, 3))}${role ? `, which the ${role.title} role uses` : ''}`, 'good');
    else if (m.matched.length) add('skills', `${You} have ${m.matched.length} of ${m.total} skills listed${role ? ` for ${role.title}` : ''}${missing[0] ? ` — ${missing[0]} would be new` : ''}`, 'neutral');
    else add('skills', `${missing[0] ? `${missing[0]} isn’t on ${your} profile yet` : 'No listed skills in common yet'} — fine if ${yourLower} ${self ? 'are' : 'are'} keen to learn`, 'note');
  }

  // 2 · complementary skills: what this person adds that the team doesn't already cover
  const mine = areasOf(person.skills);
  const teamAreas = new Set<Area>();
  others.forEach((t) => areasOf(t.skills).forEach((a) => teamAreas.add(a)));
  if (mine.size && teamAreas.size) {
    const adds = [...mine].filter((a) => !teamAreas.has(a));
    const covered = [...teamAreas].filter((a) => !mine.has(a));
    if (adds.length) {
      const feBe = (adds.includes('frontend') && covered.includes('backend')) || (adds.includes('backend') && covered.includes('frontend'));
      add('complement', feBe ? 'A strong frontend and backend combination with the current team'
        : `${You} add ${list(adds.slice(0, 2))} to a team that covers ${covered.length ? list(covered.slice(0, 2)) : 'other areas'}`, 'good');
    } else if (covered.length === 0 && mine.size) {
      add('complement', `${You} work in the same areas as the team (${list([...mine].slice(0, 2))}) — good for pairing, less new breadth`, 'neutral');
    }
  }

  // 3 · weekly availability
  const need = role?.hoursPerWeek ?? Math.min(...project.roles.filter((r) => !r.filled).map((r) => r.hoursPerWeek).concat(project.weeklyHours));
  if (person.weeklyHours && need) {
    if (person.weeklyHours >= need) add('hours', `${You} have the ~${need}h a week ${role ? 'this role' : 'the project'} asks for`, 'good');
    else if (person.weeklyHours >= need * 0.7) add('hours', `${You} have ${person.weeklyHours}h a week; ${role ? 'the role' : 'the project'} asks for about ${need}h — close`, 'neutral');
    else add('hours', `${role ? 'The role' : 'The project'} asks for about ${need}h a week; ${yourLower} listed ${person.weeklyHours}h`, 'note');
  }

  // 4 · time zone overlap with the people already on the team
  const zones = others.map((t) => overlapHours(person.timezone, t.timezone)).filter((x): x is number => x !== null);
  if (zones.length) {
    const best = Math.max(...zones);
    const asyncOk = project.isRemote && project.roles.every((r) => r.workMode === 'remote');
    if (best >= 4) add('overlap', `${best}h of shared working time with the team each day`, 'good');
    else if (best >= 1.5) add('overlap', `About ${best}h of shared working time — enough for a daily check-in`, 'neutral');
    else add('overlap', asyncOk ? 'Little overlap in working hours, but this is a remote team — async works' : 'Very little overlap in working hours with the team', asyncOk ? 'neutral' : 'note');
  }

  // 5 · experience
  if (project.experience !== 'Any') {
    const d = LEVEL[person.experience] - LEVEL[project.experience];
    if (d === 0) add('experience', `${your[0].toUpperCase()}${your.slice(1)} experience level matches what the project is aimed at`, 'good');
    else if (d > 0) add('experience', `More experienced than the project asks — could help others along`, 'neutral');
    else if (d === -1) add('experience', `A step below the project’s level — a stretch, but doable with support`, 'neutral');
    else add('experience', `The project is aimed at more experienced builders`, 'note');
  } else if (others.length) {
    const avg = others.reduce((n, t) => n + LEVEL[t.experience], 0) / others.length;
    const gap = LEVEL[person.experience] - avg;
    if (Math.abs(gap) <= 0.5) add('experience', `Similar experience to the team`, 'good');
  }

  // 6 · shared interests
  const interests = new Set(person.interests.map((i) => i.toLowerCase()));
  const shared = [project.category, ...others.flatMap((t) => t.interests)].filter((i) => interests.has(i.toLowerCase()));
  const uniq = [...new Set(shared.map((s) => s))].slice(0, 2);
  if (uniq.length) add('interests', `Shared interest in ${list(uniq)}`, 'good');

  // 7 · how they like to communicate
  if (person.communication && project.communication) {
    if (person.communication.toLowerCase() === project.communication.toLowerCase()) add('communication', `Both prefer ${project.communication}`, 'good');
    else add('communication', `${You} prefer ${person.communication}; the team uses ${project.communication}`, 'neutral');
  }

  // Never hide a concern behind good news: keep up to two notes, fill the rest with the best of the others (max five),
  // then show them good first, notes last.
  const order: Record<FitTone, number> = { good: 0, neutral: 1, note: 2 };
  const notesFirst = points.filter((p) => p.tone === 'note').slice(0, 2);
  const rest = points.filter((p) => !notesFirst.includes(p)).sort((a, b) => order[a.tone] - order[b.tone]);
  const shown = [...notesFirst, ...rest].slice(0, 5).sort((a, b) => order[a.tone] - order[b.tone]);

  const good = points.filter((p) => p.tone === 'good').length, notes = points.filter((p) => p.tone === 'note').length;
  const headline = good >= 3 && notes === 0 ? 'Looks like a good fit' : good >= 1 && notes <= 1 ? 'Some things line up well' : points.length ? 'Worth a conversation' : 'Not much to compare yet';
  return { headline, points: shown };
}
