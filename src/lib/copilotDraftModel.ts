import { sprintEnd } from '@/lib/blueprint';
import { weeksLabel } from '@/lib/roadmapPlan';
import type { Category, ProjectInput } from '@/types';

// The guided "Create with Copilot" draft, as the `copilot` Edge Function returns it. Mirrors
// supabase/functions/_shared/copilotTasks.ts (tests/unit/copilot_draft.test.ts fails if they drift apart).
export interface DraftTask { title: string; done_when: string }
export interface DraftMilestone { title: string; goal: string; start_week: number; end_week: number; tasks: DraftTask[] }
export interface DraftRole { title: string; skills: string[]; hours_per_week: number; why: string }
export interface ProjectDraft { name: string; tagline: string; category: string; problem_and_solution: string; audience: string; vision: string; in_v1: string[]; out_of_scope: string[]; tech: string[]; roles: DraftRole[]; roadmap_weeks: number; milestones: DraftMilestone[] }
export type DraftSection = keyof ProjectDraft;
export interface ChatMsg { role: 'user' | 'assistant'; text: string }

export const emptyDraft = (): ProjectDraft => ({ name: '', tagline: '', category: '', problem_and_solution: '', audience: '', vision: '', in_v1: [], out_of_scope: [], tech: [], roles: [], roadmap_weeks: 8, milestones: [] });
export const OPENING = 'Let’s turn your idea into something people can actually build. What are you hoping to create?';

/** The same minimums as the manual Create form (create.tsx MIN, blueprintErrors). An empty list means it can be created. */
export function draftMissing(d: ProjectDraft): string[] {
  const m: string[] = [];
  if (d.name.trim().length < 2) m.push('a project name');
  if (d.tagline.trim().length < 30) m.push('a one-line pitch of at least 30 characters');
  if (d.tagline.trim().length > 140) m.push('a pitch of at most 140 characters');
  if (!d.category) m.push('a category');
  if (descriptionOf(d).trim().length < 60) m.push('the problem and solution');
  if (d.in_v1.join(' ').length < 15) m.push('what V1 includes');
  if (d.out_of_scope.join(' ').length < 10) m.push('what stays out of scope');
  if (!d.tech.length) m.push('at least one technology');
  if (!d.roles.length) m.push('at least one role you need');
  else if (d.roles.some((r) => !r.skills.length || r.why.trim().length < 20)) m.push('skills and a short description for each role');
  if (d.milestones.length < 1) m.push('at least one milestone');
  return m;
}

const words = (t: string, n: number) => t.trim().split(/\s+/).filter(Boolean).slice(0, n).join(' ');
const bullets = (items: string[], max = 600) => { let out = ''; for (const it of items) { const line = `${out ? '\n' : ''}- ${it}`; if ((out + line).length > max) break; out += line; } return out; };

/** "Problem and solution", then who it is for and where it could go, as one description (the project has one description field, 300 words). */
export function descriptionOf(d: ProjectDraft): string {
  const parts = [d.problem_and_solution.trim(), d.audience.trim() ? `Who it’s for: ${d.audience.trim()}` : '', d.vision.trim() ? `Where it could go: ${d.vision.trim()}` : ''].filter(Boolean);
  return words(parts.join('\n\n'), 300);
}

/** Maps the draft onto the existing project fields, so it is created by the same createProject as the manual form. */
export function draftToProject(d: ProjectDraft, me: { country?: string | null }): ProjectInput {
  const hours = d.roles.length ? Math.round(d.roles.reduce((n, r) => n + r.hours_per_week, 0) / d.roles.length) : 6;
  return {
    name: d.name.trim(), tagline: d.tagline.trim(), description: descriptionOf(d), category: d.category as Category, stage: 'idea',
    mvpIn: bullets(d.in_v1), mvpOut: bullets(d.out_of_scope), sprintEndsOn: sprintEnd(14), techStack: d.tech.slice(0, 10), weeklyHours: Math.min(40, Math.max(1, hours)), experience: 'Any',
    roadmapWeeks: d.roadmap_weeks,
    milestones: d.milestones.map((m) => ({ title: m.title, target: weeksLabel(m.start_week, m.end_week), done: false, details: m.goal.slice(0, 300), startWeek: m.start_week, endWeek: m.end_week, tasks: m.tasks.map((t) => t.title) })),
    isRemote: true, acceptsInternational: true, communication: '', languages: ['English'], country: me.country ?? undefined,
    roles: d.roles.slice(0, 4).map((r) => ({ title: r.title, description: r.why, skills: r.skills.slice(0, 8), hoursPerWeek: r.hours_per_week, workMode: 'remote' as const })),
  } as ProjectInput;
}

