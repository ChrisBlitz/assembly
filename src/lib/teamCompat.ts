import { overlapHours } from '@/lib/geo';
import { roleFamily, type RoleFamily } from '@/lib/roles';
import type { Project, Role, User } from '@/types';

/**
 * Team-level matching, from real profiles and roles only (no AI, nothing invented):
 *  - which skills the project needs and which the team already has,
 *  - which kinds of people (design, backend…) the team has none of,
 *  - how well a given person would complement the team, with the reasons.
 */
const norm = (s: string) => s.trim().toLowerCase();
const uniq = (xs: string[]) => [...new Set(xs.map(norm))];
const pretty = (xs: string[], pool: string[]) => xs.map((x) => pool.find((p) => norm(p) === x) ?? x);

export interface TeamCoverage {
  needed: string[];
  covered: string[];
  /** Needed by an OPEN role or by the stack, and nobody on the team has it. */
  missing: string[];
  /** Kinds of role the team has nobody for (e.g. "Design"), among the roles that are open or the project's category. */
  gaps: RoleFamily[];
}

export function teamCoverage(project: Project, members: User[]): TeamCoverage {
  const open = project.roles.filter((r) => !r.filled);
  const wanted = [...open.flatMap((r) => r.skills), ...project.techStack];
  const have = new Set(members.flatMap((m) => m.skills.map(norm)));
  const needed = uniq(wanted);
  const covered = needed.filter((s) => have.has(s));
  const missing = needed.filter((s) => !have.has(s));
  const teamFamilies = new Set<RoleFamily>([
    ...project.team.map((t) => roleFamily(t.role)),
    ...members.map((m) => roleFamily(m.headline || '', m.skills)),
  ]);
  const gaps = [...new Set(open.map((r) => roleFamily(r.title, r.skills)))].filter((f) => f !== 'Other' && !teamFamilies.has(f));
  return { needed: pretty(needed, wanted), covered: pretty(covered, wanted), missing: pretty(missing, wanted), gaps };
}

export interface Compatibility {
  /** 0–100. Deterministic: the same people and project always give the same number. */
  score: number;
  role?: Role;
  /** Skills they bring that the team is missing. */
  complements: string[];
  /** Hours of the working day they share with the team (average over teammates with a time zone), or null when unknown. */
  overlap: number | null;
  reasons: string[];
  /** A plain note when schedules are likely to clash. */
  caution?: string;
}

/**
 * How well would `candidate` complement this team? Weights (sum 100): fills a skill the team lacks 40 · fits an open
 * role 25 · hours cover the role 15 · working-day overlap with the team 10 · cares about this kind of project 10.
 */
export function compatibility(candidate: User, project: Project, members: User[], affinity?: number): Compatibility {
  const cov = teamCoverage(project, members);
  const have = new Set(candidate.skills.map(norm));
  const complements = pretty(cov.missing.filter((s) => have.has(norm(s))), candidate.skills);
  const open = project.roles.filter((r) => !r.filled);
  let role: Role | undefined; let bestFit = 0;
  for (const r of open) {
    const wanted = r.skills.length ? r.skills : project.techStack;
    const f = wanted.filter((w) => have.has(norm(w))).length / Math.max(1, wanted.length);
    if (f > bestFit) { bestFit = f; role = r; }
  }
  const skillsPart = cov.missing.length ? 40 * (complements.length / cov.missing.length) : have.size ? 20 : 0;
  const rolePart = 25 * bestFit;
  const hoursPart = role ? (candidate.weeklyHours >= role.hoursPerWeek ? 15 : 15 * (candidate.weeklyHours / Math.max(1, role.hoursPerWeek))) : 0;
  const overlaps = members.filter((m) => m.id !== candidate.id).map((m) => overlapHours(candidate.timezone, m.timezone)).filter((o): o is number => o !== null);
  const overlap = overlaps.length ? Math.round((overlaps.reduce((a, b) => a + b, 0) / overlaps.length) * 2) / 2 : null;
  const overlapPart = overlap === null ? 5 : Math.min(10, (overlap / 4) * 10);
  const interested = candidate.interests.some((i) => norm(i) === norm(project.category));
  const interestPart = (interested ? 7 : 0) + (affinity ? Math.min(3, affinity * 3) : 0);
  const score = Math.round(Math.max(0, Math.min(100, skillsPart + rolePart + hoursPart + overlapPart + interestPart)));

  const reasons: string[] = [];
  if (complements.length) reasons.push(`Brings ${complements.slice(0, 3).join(', ')}, which the team doesn’t have yet`);
  if (role && bestFit > 0) reasons.push(`Knows ${role.skills.filter((s) => have.has(norm(s))).slice(0, 3).join(', ') || 'the stack'} for the ${role.title} seat`);
  if (role && candidate.weeklyHours >= role.hoursPerWeek) reasons.push(`${candidate.weeklyHours} h/week covers the ${role.hoursPerWeek} h the seat needs`);
  if (overlap !== null && overlap >= 3) reasons.push(`${overlap} h of shared working day with the team`);
  if (interested) reasons.push(`Interested in ${project.category}`);
  const caution = overlap !== null && overlap < 3 && !project.isRemote ? `Only ${overlap} h of shared working day: plan for async work` : overlap !== null && overlap < 1 ? 'Almost no shared working hours: this would be fully async' : undefined;
  return { score, role, complements, overlap, reasons, caution };
}

/** Candidates ranked by how well they complement the team (not already on it, not already applied). */
export function recommendBuilders(project: Project, users: User[], members: User[], appliedIds: Set<string>, limit = 5, affinity?: Map<string, number>): (Compatibility & { user: User })[] {
  const onTeam = new Set(project.team.map((t) => t.userId));
  return users
    .filter((u) => !onTeam.has(u.id) && !appliedIds.has(u.id) && u.skills.length > 0)
    .map((u) => ({ user: u, ...compatibility(u, project, members, affinity?.get(u.id)) }))
    .filter((c) => c.score > 0 && (c.complements.length > 0 || c.role))
    .sort((a, b) => b.score - a.score || a.user.name.localeCompare(b.user.name))
    .slice(0, limit);
}

/** Why two builders might work well together: what each brings the other, and when they can talk. */
export function pairReasons(a: User, b: User): string[] {
  const sa = new Set(a.skills.map(norm)), sb = new Set(b.skills.map(norm));
  const aOnly = a.skills.filter((s) => !sb.has(norm(s))), bOnly = b.skills.filter((s) => !sa.has(norm(s)));
  const out: string[] = [];
  if (bOnly.length) out.push(`${b.name.split(' ')[0]} adds ${bOnly.slice(0, 3).join(', ')} that ${a.name.split(' ')[0]} doesn’t list`);
  if (aOnly.length) out.push(`${a.name.split(' ')[0]} adds ${aOnly.slice(0, 3).join(', ')} that ${b.name.split(' ')[0]} doesn’t list`);
  const shared = a.interests.filter((i) => b.interests.some((j) => norm(i) === norm(j)));
  if (shared.length) out.push(`Both interested in ${shared.slice(0, 2).join(' and ')}`);
  const o = overlapHours(a.timezone, b.timezone);
  if (o !== null) out.push(o >= 3 ? `${o} h of shared working day` : 'Mostly different hours: best for async work');
  return out;
}
