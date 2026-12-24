/**
 * The password-reset email links back into the app with the session tokens in the URL fragment:
 *   assembly://reset-password#access_token=…&refresh_token=…&type=recovery
 * Errors (expired link etc.) arrive the same way as error_description.
 */
export type RecoveryLink = { kind: 'tokens'; accessToken: string; refreshToken: string } | { kind: 'error'; message: string } | { kind: 'none' };

export function parseRecoveryLink(url: string | null | undefined): RecoveryLink {
  if (!url) return { kind: 'none' };
  const frag = url.includes('#') ? url.split('#')[1] : url.includes('?') ? url.split('?')[1] : '';
  const q = new URLSearchParams(frag);
  const err = q.get('error_description') ?? q.get('error');
  if (err) return { kind: 'error', message: /expired|invalid/i.test(err) ? 'That reset link has expired. Request a new one.' : err.replace(/\+/g, ' ') };
  const access = q.get('access_token'), refresh = q.get('refresh_token');
  return access && refresh ? { kind: 'tokens', accessToken: access, refreshToken: refresh } : { kind: 'none' };
}
