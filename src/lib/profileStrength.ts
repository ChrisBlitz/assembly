import type { User } from '@/types';
import { colors } from '@/theme';

/**
 * Profile completeness, 0–100. Each item is worth points that reflect how much it helps a
 * project owner decide on an application (skills + a short bio matter most).
 */
export interface StrengthItem {
  key: 'skills' | 'bio' | 'pastWork' | 'headline' | 'interests' | 'availability' | 'github' | 'photo';
  /** What to do, phrased as an action. */
  label: string;
  points: number;
  earned: number;
  done: boolean;
}

export interface Strength {
  score: number;
  items: StrengthItem[];
  /** Incomplete items, biggest gain first. */
  todo: StrengthItem[];
  level: 'Just started' | 'Taking shape' | 'Strong' | 'All-star';
  color: string;
  /** Good enough to apply without a nudge. */
  ready: boolean;
}

/** Below this, the apply flow gently suggests finishing the profile first. */
export const APPLY_READY = 50;

export function profileStrength(u: User): Strength {
  const skillsEarned = Math.round(25 * Math.min(u.skills.length, 3) / 3);
  const hoursSet = u.onboarded || u.weeklyHours !== 5; // 5 is the untouched default

  const items: StrengthItem[] = [
    { key: 'skills', label: u.skills.length ? `Add ${3 - Math.min(3, u.skills.length)} more skill${3 - u.skills.length === 1 ? '' : 's'}` : 'Add your top 3 skills', points: 25, earned: skillsEarned, done: u.skills.length >= 3 },
    { key: 'bio', label: 'Write a short bio', points: 15, earned: u.bio.trim().length >= 40 ? 15 : 0, done: u.bio.trim().length >= 40 },
    { key: 'pastWork', label: 'Add a past project', points: 15, earned: (u.pastProjects?.length ?? 0) > 0 ? 15 : 0, done: (u.pastProjects?.length ?? 0) > 0 },
    { key: 'headline', label: 'Add a headline', points: 10, earned: u.headline.trim() ? 10 : 0, done: !!u.headline.trim() },
    { key: 'interests', label: 'Pick your interests', points: 10, earned: u.interests.length ? 10 : 0, done: u.interests.length > 0 },
    { key: 'availability', label: 'Set your weekly availability', points: 10, earned: hoursSet ? 10 : 0, done: hoursSet },
    { key: 'github', label: 'Link your GitHub', points: 10, earned: u.github ? 10 : 0, done: !!u.github },
    { key: 'photo', label: 'Add a profile photo', points: 5, earned: u.avatarUrl ? 5 : 0, done: !!u.avatarUrl },
  ];

  const score = items.reduce((n, i) => n + i.earned, 0);
  const todo = items.filter((i) => !i.done).sort((a, b) => (b.points - b.earned) - (a.points - a.earned));
  const [level, color] =
    score >= 85 ? (['All-star', colors.live] as const)
    : score >= 60 ? (['Strong', colors.live] as const)
    : score >= 35 ? (['Taking shape', colors.idea] as const)
    : (['Just started', colors.danger] as const);

  return { score, items, todo, level, color, ready: score >= APPLY_READY };
}
