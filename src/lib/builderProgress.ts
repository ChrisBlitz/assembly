import type { Application, Contribution, Project, Task } from '@/types';

/**
 * "My progress": one person's building journey, summarised from their real records. No scores and no points: counts and
 * lists that say what happened and what is next.
 */
const DAY = 86_400_000;
const norm = (s: string) => s.trim().toLowerCase();

export interface NextAction { key: string; label: string; detail: string; href: string }
export interface Progress {
  current: Project[];
  shipped: Project[];
  /** Tasks assigned to me that aren't done, soonest due first. */
  responsibilities: Task[];
  deadlines: Task[];
  applications: { pending: Application[]; accepted: Application[]; declined: Application[] };
  weekly: { tasksDone: number; updatesPosted: number };
  accomplishments: { title: string; detail: string; at: string }[];
  skills: { skill: string; projects: number }[];
  nextActions: NextAction[];
}

export function builderProgress(input: {
  meId: string; mySkills: string[]; projects: Project[]; applications: Application[]; tasks: Task[]; contributions: Contribution[];
  pendingReviews: number; checkinDue: Project[]; now?: number;
}): Progress {
  const { meId, projects, applications, tasks, contributions } = input;
  const now = input.now ?? Date.now();
  const mine = projects.filter((p) => p.ownerId === meId || p.team.some((t) => t.userId === meId));
  const current = mine.filter((p) => !p.shippedAt && p.lifecycle !== 'dormant');
  const shipped = mine.filter((p) => !!p.shippedAt);
  const open = tasks.filter((t) => t.assigneeId === meId && t.status !== 'done').sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'));
  const week = now - 7 * DAY;
  const myApps = applications.filter((a) => a.applicantId === meId);
  const doneThisWeek = tasks.filter((t) => t.assigneeId === meId && t.completedAt && new Date(t.completedAt).getTime() >= week).length;
  const updates = mine.flatMap((p) => p.updates.filter((u) => u.authorId === meId && new Date(u.createdAt).getTime() >= week)).length;

  const accomplishments = [
    ...shipped.map((p) => ({ title: `Shipped ${p.name}`, detail: p.shippedNote || p.tagline, at: p.shippedAt! })),
    ...mine.flatMap((p) => p.milestones.filter((m) => m.done && m.assigneeId === meId).map((m) => ({ title: `Finished “${m.title}”`, detail: p.name, at: p.lastProgressAt ?? p.lastActivityAt }))),
    ...tasks.filter((t) => t.assigneeId === meId && t.status === 'done' && t.completedAt).map((t) => ({ title: `Done: ${t.title}`, detail: mine.find((p) => p.id === t.projectId)?.name ?? '', at: t.completedAt! })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);

  // Skills seen in real work: the stack and role skills of every project I've been on, counted by project.
  const mineSet = new Set(input.mySkills.map(norm));
  const counts = new Map<string, { label: string; n: number }>();
  for (const p of mine) {
    const seen = new Set<string>();
    const mySeat = p.roles.filter((r) => r.title && p.team.some((t) => t.userId === meId && norm(t.role) === norm(r.title)));
    for (const s of [...p.techStack, ...mySeat.flatMap((r) => r.skills)]) {
      const k = norm(s); if (seen.has(k)) continue; seen.add(k);
      const c = counts.get(k) ?? { label: s, n: 0 }; c.n += 1; counts.set(k, c);
    }
  }
  const skills = [...counts.entries()].map(([k, v]) => ({ skill: v.label, projects: v.n, listed: mineSet.has(k) })).sort((a, b) => b.projects - a.projects || a.skill.localeCompare(b.skill)).slice(0, 8).map(({ skill, projects: n }) => ({ skill, projects: n }));

  const next: NextAction[] = [];
  for (const p of input.checkinDue) next.push({ key: `checkin:${p.id}`, label: `Check in on ${p.name}`, detail: 'Your weekly check-in is open', href: `/workspace/${p.id}` });
  if (input.pendingReviews > 0) next.push({ key: 'reviews', label: `Review ${input.pendingReviews} ${input.pendingReviews === 1 ? 'contribution' : 'contributions'}`, detail: 'Teammates are waiting for you', href: '/workspace' });
  const overdue = open.filter((t) => t.dueOn && new Date(`${t.dueOn.slice(0, 10)}T23:59:59`).getTime() < now);
  if (overdue.length) next.push({ key: 'overdue', label: `${overdue.length} overdue ${overdue.length === 1 ? 'task' : 'tasks'}`, detail: overdue[0].title, href: `/workspace/${overdue[0].projectId}` });
  if (open.length && !overdue.length) next.push({ key: 'task', label: 'Work on your next task', detail: open[0].title, href: `/workspace/${open[0].projectId}` });
  if (!mine.length && !myApps.some((a) => a.status === 'pending')) next.push({ key: 'find', label: 'Find a project that fits', detail: 'Your matched seats are ranked on Discover', href: '/discover' });
  if (shipped.length === 0 && current.length > 0 && contributions.some((c) => c.userId === meId && c.checkinsCount === 0)) next.push({ key: 'first', label: 'Log your first check-in', detail: 'Contributions need evidence to count', href: `/workspace/${current[0].id}` });

  return {
    current, shipped, responsibilities: open, deadlines: open.filter((t) => t.dueOn).slice(0, 5),
    applications: { pending: myApps.filter((a) => a.status === 'pending'), accepted: myApps.filter((a) => a.status === 'accepted'), declined: myApps.filter((a) => a.status === 'declined') },
    weekly: { tasksDone: doneThisWeek, updatesPosted: updates }, accomplishments, skills, nextActions: next.slice(0, 5),
  };
}
