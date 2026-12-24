/**
 * Choosing your own @handle. Handles start as the part of the email address before the @ (migration 019), which can reveal part of
 * someone's email, so people can change it in onboarding and in Settings. The database keeps handles unique.
 */
export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
const RESERVED = new Set(['admin', 'administrator', 'assembly', 'support', 'help', 'api', 'root', 'system', 'staff', 'team', 'moderator', 'mod', 'official',
  'security', 'privacy', 'legal', 'terms', 'settings', 'login', 'signin', 'signup', 'sign_in', 'sign_up', 'discover', 'inbox', 'notifications', 'workspace',
  'project', 'projects', 'profile', 'me', 'you', 'null', 'undefined', 'anonymous', 'everyone', 'here', 'founder']);

/** "  @Dana_W " becomes "dana_w". */
export const normalizeHandle = (v: string) => v.trim().replace(/^@+/, '').toLowerCase();

/** A plain sentence if the handle cannot be used, otherwise null. Availability is checked separately (it needs the database). */
export function handleProblem(input: string): string | null {
  const h = normalizeHandle(input);
  if (!h) return 'Choose a handle.';
  if (h.length < HANDLE_MIN) return `At least ${HANDLE_MIN} characters.`;
  if (h.length > HANDLE_MAX) return `At most ${HANDLE_MAX} characters.`;
  if (!/^[a-z0-9_]+$/.test(h)) return 'Use only letters, numbers and _ (no spaces or dots).';
  if (!/[a-z]/.test(h)) return 'Include at least one letter.';
  if (/^_|_$/.test(h) || h.includes('__')) return 'An underscore can’t start or end it, or appear twice in a row.';
  if (RESERVED.has(h)) return 'That handle is reserved. Try another.';
  return null;
}

/** True when the database refused because the handle already belongs to someone (unique violation). */
export const isHandleTakenError = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null;
  return x?.code === '23505' || /profiles_handle_key|duplicate key.*handle/i.test(x?.message ?? '');
};
