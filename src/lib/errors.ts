/** Turns raw Supabase / fetch errors into something a person can act on. */
export function friendlyMessage(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : typeof raw === 'string' ? raw : '';
  const m = text.toLowerCase();
  if (m.includes('network request failed') || m.includes('failed to fetch') || m.includes('network error') || m.includes('timed out') || m.includes('timeout'))
    return 'Can’t reach the server. Check your connection and try again.';
  if (m.includes('jwt') || m.includes('not authenticated') || m.includes('signed out'))
    return 'Your session expired. Please sign in again.';
  if (m.includes('schema cache') || (m.includes('could not find') && m.includes('column')))
    return 'The app has newer features than your database. Run the latest SQL migrations in Supabase (see supabase/check_migrations.sql), then try again.';
  if (m.includes('row-level security') || m.includes('permission denied'))
    return 'You don’t have permission to do that.';
  return text || 'Something went wrong. Please try again.';
}

export const toError = (e: { message: string }) => new Error(friendlyMessage(e.message));
