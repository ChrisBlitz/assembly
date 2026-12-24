import { sendFeedback } from '@/lib/feedback';
import type { TagKind } from '@/lib/tagCheck';

/** "Can't find it? Suggest it": sends the typed name to the people who run Assembly through the normal feedback channel. */
export async function suggestTag(kind: TagKind, value: string, route: string): Promise<void> {
  await sendFeedback({ category: 'missing', severity: 'minor', message: `Suggested ${kind === 'skill' ? 'skill' : 'interest'} for the list: ${value.trim().slice(0, 40)}`, route, contactOk: false });
}
