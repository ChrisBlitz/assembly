import type { Project, Role, User } from '@/types';

export interface SkillMatch { matched: string[]; total: number; label: string; ratio: number }

/**
 * How well an applicant's skills cover a role. Uses the role's own skill list when set,
 * otherwise falls back to the project's tech stack.
 */
export function skillMatch(applicant: Pick<User, 'skills'>, role: Role | undefined, project: Project): SkillMatch | null {
  const wanted = role?.skills.length ? role.skills : project.techStack;
  if (!wanted.length) return null;
  const have = new Set(applicant.skills.map((s) => s.toLowerCase()));
  const matched = wanted.filter((w) => have.has(w.toLowerCase()));
  return {
    matched,
    total: wanted.length,
    ratio: matched.length / wanted.length,
    label: `${matched.length}/${wanted.length} ${role?.skills.length ? 'role' : 'stack'} skills`,
  };
}
