import type { Project, Stage } from '@/types';
import { colors } from '@/theme';

/** Friendlier stage wording used across the simple screens. */
export const stageWord = (s: Stage) => (s === 'idea' ? 'Early Stage' : s === 'building' ? 'In Progress' : 'Live');
/** One-word status for project rows: "Active · 3 members" / "Planning · 0 members". */
export const statusWord = (p: Project) => (p.lifecycle === 'dormant' ? 'Dormant' : p.stage === 'idea' ? 'Planning' : p.stage === 'building' ? 'Active' : 'Live');
export const statusColor = (p: Project) => (p.lifecycle === 'dormant' ? colors.faint : p.stage === 'idea' ? colors.idea : colors.live);
