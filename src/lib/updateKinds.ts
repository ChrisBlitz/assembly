import type { UpdateKind } from '@/types';
import { colors } from '@/theme';

/** Dev-log entry types. */
export const UPDATE_KINDS: Record<UpdateKind, { label: string; color: string; hint: string }> = {
  progress: { label: 'Progress', color: colors.ink, hint: 'What moved forward' },
  shipped: { label: 'Shipped', color: colors.live, hint: 'Something is out the door' },
  blocked: { label: 'Blocked', color: colors.idea, hint: 'Stuck — ask for help' },
  learned: { label: 'Learned', color: colors.faint, hint: 'A lesson worth sharing' },
};

export const GENERAL_KINDS: UpdateKind[] = ['progress', 'shipped', 'blocked', 'learned'];
