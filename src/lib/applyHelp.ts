import type { ExperienceLevel, Milestone, Role } from '@/types';

/**
 * Small, honest starting points for an application. They are drafts the applicant edits, built only from what is known:
 * the role, the project's first unfinished milestone, and the applicant's own skills. Nothing is invented about them.
 */
export const CONTRIBUTION_MAX = 400;

const lc = (s: string) => s.trim().toLowerCase();
const areaFor = (role: Pick<Role, 'title' | 'skills'>) => {
  const t = lc(role.title);
  if (/design|ux|ui/.test(t)) return 'design';
  if (/front|web|mobile|ios|android|react/.test(t)) return 'frontend';
  if (/back|api|server|data|ml|ai/.test(t)) return 'backend';
  if (/product|pm|research/.test(t)) return 'product';
  return 'general';
};

/** A first-week plan that is small enough to finish: get set up, then one concrete piece of the first unfinished milestone. */
export function week1Draft(role: Pick<Role, 'title' | 'skills'>, milestones: Pick<Milestone, 'title' | 'done'>[], level: ExperienceLevel): string {
  const next = milestones.find((m) => !m.done)?.title;
  const where = next ? ` for “${next}”` : '';
  const piece = {
    design: `sketch the main screen${where} and share a clickable first version for feedback`,
    frontend: `build one screen${where} with placeholder data and open it for review`,
    backend: `set up one working endpoint or table${where}, with a short note on how to test it`,
    product: `write a one-page plan${where}: who it is for, the first three tasks, and what “done” means`,
    general: `finish one small task${where} and share it with the team for review`,
  }[areaFor(role)];
  const start = level === 'Beginner' ? 'Get the project running on my machine and ask the team where to start, then' : 'Get set up and read through the plan, then';
  return `${start} ${piece}.`;
}

/** "What you can bring", from the skills the role asks for that the applicant actually has. */
export function contributionDraft(role: Pick<Role, 'title' | 'skills'>, mySkills: string[], level: ExperienceLevel): string {
  const wanted = new Set(role.skills.map(lc));
  const match = mySkills.filter((s) => wanted.has(lc(s))).slice(0, 3);
  const others = mySkills.filter((s) => !wanted.has(lc(s))).slice(0, 2);
  const lead = match.length ? `I can bring ${match.join(', ')} to the ${role.title} role` : mySkills.length ? `I can bring ${mySkills.slice(0, 3).join(', ')}` : `I can bring steady effort to the ${role.title} role`;
  const extra = others.length && match.length ? `, plus ${others.join(' and ')}` : '';
  const tone = level === 'Beginner' ? ' I’m newer to team projects, so I’ll start small, ask early and keep the team updated.' : ' I’ll keep my tasks moving and share progress every week.';
  return `${lead}${extra}.${tone}`.slice(0, CONTRIBUTION_MAX);
}

/** How the hours someone offers compare with what the role asks for, in words for the founder. */
export function hoursFit(offered: number | undefined, asked: number): { text: string; ok: boolean } | null {
  if (!offered) return null;
  if (offered >= asked) return { text: `${offered} h/week · meets the ${asked} h this role asks for`, ok: true };
  return { text: `${offered} h/week · the role asks for ${asked} h`, ok: false };
}
