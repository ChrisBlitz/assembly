import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { parseAuthReturn } from '@/lib/githubAuth';
import { resetAllFilters } from '@/lib/exploreFilters';
import { friendlyMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { unregisterPush } from '@/lib/push';
import { recovery } from '@/lib/recovery';

interface AuthState { session: Session | null; loading: boolean }

const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });
  const qc = useQueryClient();

  useEffect(() => {
    supabase.auth.getSession()
      .then(({ data }) => setState({ session: data.session, loading: false }))
      .catch(() => setState({ session: null, loading: false })); // unreadable storage → treat as signed out, don't hang on the splash
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') { qc.clear(); resetAllFilters(); } // never leak one user's state to the next
      setState({ session, loading: false });
    });
    return () => sub.subscription.unsubscribe();
  }, [qc]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useSession = () => useContext(AuthContext);

export type AuthResult = { ok: true; needsConfirmation?: boolean } | { ok: false; message: string };

function friendly(message: string): string {
  const net = friendlyMessage(message);
  if (net !== message) return net;
  const m = message.toLowerCase();
  if (m.includes('invalid login')) return 'Wrong email or password.';
  if (m.includes('already registered')) return 'An account with this email already exists. Try signing in.';
  if (m.includes('password should be')) return 'Password must be at least 6 characters.';
  if (m.includes('rate limit')) return 'Too many attempts. Please wait a minute and try again.';
  if (m.includes('email not confirmed')) return 'Please confirm your email first, then sign in.';
  return message;
}

/**
 * Someone who signed in with GitHub has proven that GitHub account, exactly as if they had connected it in Settings, so record it
 * (the same server function the Settings connect flow uses). Best effort: sign-in must never fail because of this.
 */
async function recordGithubIdentity(): Promise<void> {
  try {
    const { data } = await supabase.auth.getUserIdentities();
    if (data?.identities.some((i) => i.provider === 'github')) await supabase.rpc('sync_github_identity');
  } catch { /* the sign-in itself already worked */ }
}

export const auth = {
  async signIn(email: string, password: string): Promise<AuthResult> {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) recovery.end(); // signing in the ordinary way ends any half-finished password reset
    return error ? { ok: false, message: friendly(error.message) } : { ok: true };
  },
  async signUp(name: string, email: string, password: string): Promise<AuthResult> {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      // Browser: the confirmation email links back to this site (phones keep the project's default).
      options: { data: { name: name.trim() }, ...(Platform.OS === 'web' ? { emailRedirectTo: `${window.location.origin}/sign-in?mode=in` } : null) },
    });
    if (error) return { ok: false, message: friendly(error.message) };
    // No session means email confirmation is enabled on the project.
    return { ok: true, needsConfirmation: !data.session };
  },
  /**
   * Google or GitHub sign-in / sign-up (one button each: the provider creates the account the first time). Needs, once, in the Supabase
   * dashboard: Authentication → Providers → that provider enabled with its own OAuth app, and the redirect addresses allowed
   * (docs/OAUTH_PRODUCTION_SETUP.md). Browser: leaves for the provider in this tab and comes back to /sign-in, where finishOAuthReturn()
   * completes it. Supabase uses the secure code flow with its own state check; no secret ever reaches the browser.
   */
  async signInWithProvider(provider: 'google' | 'github'): Promise<AuthResult> {
    const label = provider === 'google' ? 'Google' : 'GitHub';
    const fail = (m: string): AuthResult => ({ ok: false, message: /provider is not enabled|unsupported provider/i.test(m) ? `${label} sign-in isn’t switched on yet.` : friendly(m) });
    if (Platform.OS === 'web') {
      const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/sign-in` } });
      return error ? fail(error.message) : { ok: true }; // the page is navigating to the provider
    }
    const redirectTo = Linking.createURL('google-signed-in');
    const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } });
    if (error || !data?.url) return fail(error?.message ?? `Couldn’t start ${label} sign-in.`);
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') return { ok: true }; // cancelled: not an error
    return auth.finishOAuthReturn(result.url);
  },
  signInWithGoogle(): Promise<AuthResult> { return auth.signInWithProvider('google'); },
  signInWithGithub(): Promise<AuthResult> { return auth.signInWithProvider('github'); },
  /** Stores the session Supabase sends back after Google or GitHub (implicit or PKCE). */
  async finishOAuthReturn(url: string): Promise<AuthResult> {
    const back = parseAuthReturn(url);
    if (back.error) return { ok: false, message: friendly(back.error) };
    let failed: string | null = null;
    if (back.code || back.accessToken) recovery.end(); // a provider sign-in replaces any half-finished password reset
    if (back.code) { const { error } = await supabase.auth.exchangeCodeForSession(back.code); failed = error?.message ?? null; }
    else if (back.accessToken && back.refreshToken) { const { error } = await supabase.auth.setSession({ access_token: back.accessToken, refresh_token: back.refreshToken }); failed = error?.message ?? null; }
    else return { ok: true };
    if (failed) return { ok: false, message: friendly(failed) };
    await recordGithubIdentity();
    return { ok: true };
  },
  /** Sends a reset link. Always reports success so the form can't be used to discover which emails have accounts. */
  async requestPasswordReset(email: string, redirectTo: string): Promise<AuthResult> {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error && /rate limit|network|fetch/i.test(error.message)) return { ok: false, message: friendly(error.message) };
    return { ok: true };
  },
  /** Called from the reset screen once the emailed link has signed the user in. */
  async setNewPassword(password: string): Promise<AuthResult> {
    const { error } = await supabase.auth.updateUser({ password });
    return error ? { ok: false, message: friendly(error.message) } : { ok: true };
  },
  /** Permanently deletes the account (server function hands owned projects to teammates first). */
  async deleteAccount(uid: string): Promise<AuthResult> {
    // Best-effort cleanup of the person's uploaded images; the account deletion below is what matters.
    for (const bucket of ['avatars', 'project-covers']) {
      try {
        const { data } = await supabase.storage.from(bucket).list(uid);
        if (data?.length) await supabase.storage.from(bucket).remove(data.map((f) => `${uid}/${f.name}`));
      } catch { /* ignore */ }
    }
    const { error } = await supabase.rpc('delete_my_account');
    if (error) return { ok: false, message: friendly(error.message) };
    await supabase.auth.signOut().catch(() => {});
    return { ok: true };
  },
  async signOut() {
    recovery.end();
    await unregisterPush(); // before the session ends, so the database accepts it
    // A network failure makes the server-wide sign-out return an error and leave the session in storage, which would look
    // like "Sign out did nothing" on a shared computer. Signing out THIS device never needs the network, so do that instead.
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  },
};
