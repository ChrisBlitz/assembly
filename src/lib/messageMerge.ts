/**
 * Pure merging for live chats (no I/O, unit-tested). A message is the same message whether it arrives as the optimistic
 * local copy, the server's reply to our insert, or a Realtime event: matched by id, or by the client id it was sent
 * with. That is what keeps a retry, or an event racing the insert, from ever showing twice.
 */
export type DMStatus = 'sent' | 'sending' | 'queued' | 'failed';
export interface DM { id: string; clientId?: string; fromId: string; toId: string; body: string; createdAt: string; readAt?: string; status: DMStatus }

/** Direct messages, oldest → newest. */
export function mergeMessage(list: DM[], m: DM): DM[] {
  const i = list.findIndex((x) => x.id === m.id || (!!m.clientId && x.clientId === m.clientId));
  const next = i >= 0 ? list.map((x, j) => (j === i ? { ...x, ...m } : x)) : [...list, m];
  return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

type FeedItem = { id: string; clientId?: string; createdAt: string; status?: 'sending' | 'failed' };
/** Team feed, newest → oldest. A stored copy clears the local "sending"/"failed" state. */
export function mergePost<T extends FeedItem>(list: T[], p: T): T[] {
  const i = list.findIndex((x) => x.id === p.id || (!!p.clientId && x.clientId === p.clientId));
  const next = i >= 0 ? list.map((x, j) => (j === i ? { ...x, ...p, status: p.status } : x)) : [p, ...list];
  return next.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
