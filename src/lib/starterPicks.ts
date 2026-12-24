import { skillMatch } from '@/lib/match';
import { hasProfileSignal, rankProjects } from '@/lib/recommend';
import type { Application, Project, Role, User } from '@/types';

/** Below this the match is too weak to put in front of someone as a personal recommendation. */
const MIN_FIT = 35;

export interface StarterPick { project: Project; role: Role; why: string[]; score: number }

/** Which open role on this project suits this person best: most skills in common, then the closest hours. */
export function bestRole(p: Project, me: User, applications: Application[]): Role | undefined {
  const open = p.roles.filter((r) => !r.filled && !applications.some((a) => a.roleId === r.id && a.applicantId === me.id && a.status !== 'expired'));
  return open
    .map((r) => ({ r, ratio: skillMatch(me, r, p)?.ratio ?? 0, gap: Math.abs(r.hoursPerWeek - me.weeklyHours) }))
    .sort((a, b) => b.ratio - a.ratio || a.gap - b.gap)[0]?.r;
}

/**
 * Three specific projects to start with. Every one has an open role the person could apply for today,
 * comes from a team that is actually active, and (where possible) spans different areas so the choice is real.
 */
export function pickStarters(projects: Project[], me: User, applications: Application[], count = 3): StarterPick[] {
  const { order, scores } = rankProjects(projects, me, applications);
  const signal = hasProfileSignal(me);
  const eligible = order.flatMap((p) => {
    if (p.lifecycle !== 'active' || p.ownerId === me.id || !p.recruiting || p.shippedAt) return [];
    if (p.team.some((t) => t.userId === me.id)) return [];
    // Better to show two good projects than pad the list: skip clear mismatches.
    if (me.experience === 'Beginner' && p.experience === 'Advanced') return [];
    if (signal && (scores.get(p.id)?.score ?? 0) < MIN_FIT) return [];
    const role = bestRole(p, me, applications);
    return role ? [{ p, role }] : [];
  });

  const chosen: typeof eligible = [];
  const cats = new Set<string>();
  for (const e of eligible) { if (chosen.length < count && !cats.has(e.p.category)) { chosen.push(e); cats.add(e.p.category); } }
  for (const e of eligible) { if (chosen.length < count && !chosen.includes(e)) chosen.push(e); } // not enough variety → best remaining

  return chosen.map(({ p, role }) => {
    const rec = scores.get(p.id);
    const m = skillMatch(me, role, p);
    const why: string[] = [];
    if (m && m.matched.length) why.push(`You know ${m.matched.slice(0, 3).join(', ')} — the ${role.title} role uses ${m.matched.length === m.total ? 'exactly that' : 'it'}`);
    const skillLine = why.length > 0; // the role-specific skill line already covers skill reasons
    for (const r of rec?.reasons ?? []) if (why.length < 2 && !(skillLine && /skill|needs your|every skill/i.test(r)) && !why.some((w) => w.toLowerCase().includes(r.toLowerCase().slice(0, 12)))) why.push(r);
    if (!why.length) why.push(p.tagline);
    return { project: p, role, why, score: rec?.score ?? 0 };
  });
}
