import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

/**
 * GitHub proof of work (migration 044 + the github-verify / github-activity Edge Functions).
 *
 * Connecting uses OAuth through Supabase identity linking, so the GitHub account is PROVEN (GitHub signs it), never
 * typed in. Needs, once, in the Supabase dashboard: Authentication → Providers → GitHub enabled (with a GitHub OAuth
 * app), "Allow manual linking" on, and `assembly://github-linked` in the redirect allow-list. See docs/LAUNCH_SETUP.md.
 */

export type GithubAccount = { userId: string; githubId: number; login: string; linkedAt: string };
export type GithubStatus = 'verified' | 'author_mismatch' | 'wrong_repo' | 'before_join' | 'claimed_elsewhere' | 'unlinked' | 'not_github' | 'not_found' | 'error';

/** Plain words for each verdict, and whether it counts as verified. */
export const GITHUB_STATUS: Record<GithubStatus, { label: string; detail: string; good: boolean }> = {
  verified: { label: 'Verified on GitHub', detail: 'Exists in the project’s repo, authored by their connected GitHub account, after they joined.', good: true },
  author_mismatch: { label: 'Not their GitHub work', detail: 'GitHub shows a different author than the account they connected.', good: false },
  wrong_repo: { label: 'Different repository', detail: 'The link isn’t in this project’s GitHub repository.', good: false },
  before_join: { label: 'Made before they joined', detail: 'GitHub dates this before they joined the team.', good: false },
  claimed_elsewhere: { label: 'Already claimed', detail: 'This pull request or commit was already verified for someone else.', good: false },
  unlinked: { label: 'GitHub not connected', detail: 'They haven’t connected GitHub, so it can’t be checked.', good: false },
  not_github: { label: 'Not a GitHub link', detail: 'Only GitHub pull requests and commits can be checked automatically.', good: false },
  not_found: { label: 'Not found on GitHub', detail: 'GitHub says it doesn’t exist, or the repository is private.', good: false },
  error: { label: 'Couldn’t reach GitHub', detail: 'Try checking again in a minute.', good: false },
};

const REDIRECT = () => Linking.createURL('github-linked');

/** Reads the tokens or code Supabase sends back after GitHub (implicit or PKCE flow). */
export function parseAuthReturn(url: string): { accessToken?: string; refreshToken?: string; code?: string; error?: string } {
  const at = url.search(/[?#]/);
  const rest = at >= 0 ? url.slice(at + 1) : '';
  const q = new URLSearchParams(rest.replace(/#/g, '&'));
  const error = q.get('error_description') ?? q.get('error') ?? undefined;
  return { accessToken: q.get('access_token') ?? undefined, refreshToken: q.get('refresh_token') ?? undefined, code: q.get('code') ?? undefined, error: error?.replace(/\+/g, ' ') };
}

/** Opens GitHub's consent screen, links the identity to this account, then records it. Returns the GitHub login. */
export async function connectGithub(): Promise<string | null> {
  // Browser: go to GitHub in this tab (popups are often blocked after an await); /github-linked finishes the job on return.
  if (Platform.OS === 'web') {
    const redirectTo = `${window.location.origin}/github-linked`;
    const { error } = await supabase.auth.linkIdentity({ provider: 'github', options: { redirectTo, scopes: 'read:user' } });
    if (error) throw new Error(/manual linking/i.test(error.message) ? 'GitHub connection isn’t switched on yet (Supabase: allow manual linking).' : error.message);
    return null; // the page is navigating to GitHub
  }
  const redirectTo = REDIRECT();
  const { data, error } = await supabase.auth.linkIdentity({ provider: 'github', options: { redirectTo, skipBrowserRedirect: true, scopes: 'read:user' } });
  if (error) throw new Error(/manual linking/i.test(error.message) ? 'GitHub connection isn’t switched on yet (Supabase: allow manual linking).' : error.message);
  if (!data?.url) throw new Error('Couldn’t start GitHub sign-in.');
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return null; // cancelled
  return finishGithubLink(result.url);
}

/** Takes the URL GitHub/Supabase sent back, stores the refreshed session, and records the proven GitHub account. */
export async function finishGithubLink(url: string): Promise<string | null> {
  const back = parseAuthReturn(url);
  if (back.error) throw new Error(/already/i.test(back.error) ? 'That GitHub account is already connected to another Assembly account.' : back.error);
  if (back.code) await supabase.auth.exchangeCodeForSession(back.code);
  else if (back.accessToken && back.refreshToken) await supabase.auth.setSession({ access_token: back.accessToken, refresh_token: back.refreshToken });
  const { data: login, error: e } = await supabase.rpc('sync_github_identity');
  if (e) throw e;
  return (login as string | null) ?? null;
}

export async function disconnectGithub(): Promise<void> {
  const { data } = await supabase.auth.getUserIdentities();
  const gh = data?.identities.find((i) => i.provider === 'github');
  if (gh) { const { error } = await supabase.auth.unlinkIdentity(gh); if (error) throw error; }
  await supabase.rpc('unlink_github_account');
}

export const githubAccountKey = (userId: string) => ['github-account', userId] as const;

/** Someone's proven GitHub account, or null. */
export function useGithubAccount(userId: string | undefined) {
  return useQuery({
    queryKey: githubAccountKey(userId ?? ''),
    enabled: !!userId,
    staleTime: 5 * 60_000,
    retry: 0,
    queryFn: async (): Promise<GithubAccount | null> => {
      const { data, error } = await supabase.from('github_accounts').select('*').eq('user_id', userId!).maybeSingle();
      if (error) return null;
      return data ? { userId: data.user_id, githubId: Number(data.github_id), login: data.login, linkedAt: data.linked_at } : null;
    },
  });
}

export function useRefreshGithubAccount() {
  const qc = useQueryClient();
  return (userId: string) => qc.invalidateQueries({ queryKey: githubAccountKey(userId) });
}

/** A GitHub pull request or commit link (the kinds the server can verify). */
export const isGithubProof = (url?: string | null) => /^https?:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+\/(pull|commit)\/[0-9a-f]+/i.test((url ?? '').trim());

/** Ask the server to check a check-in's GitHub link now. */
export async function verifyOnGithub(target: { checkinId: string } | { projectId: string }): Promise<GithubStatus | null> {
  const { data, error } = await supabase.functions.invoke('github-verify', { body: target });
  if (error) return null;
  return ((data as { status?: GithubStatus })?.status) ?? null;
}

export type MemberGithub = { userId: string; login: string | null; verifiedContributions: number; prsMerged: number; commits: number };

/** Per member: proven GitHub account, GitHub-verified contributions, real merged PRs and commits in the project repo. */
export function useProjectGithub(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['project-github', projectId],
    enabled: !!projectId && enabled,
    staleTime: 60_000,
    retry: 0,
    queryFn: async (): Promise<Map<string, MemberGithub>> => {
      const { data, error } = await supabase.rpc('project_github_summary', { p_project: projectId });
      if (error) return new Map();
      return new Map((data as { user_id: string; login: string | null; verified_contributions: number; prs_merged: number; commits: number }[])
        .map((r) => [r.user_id, { userId: r.user_id, login: r.login, verifiedContributions: r.verified_contributions, prsMerged: r.prs_merged, commits: r.commits }]));
    },
  });
}

/** Pull fresh PR and commit counts from GitHub for everyone on the team who connected GitHub. */
export async function syncGithubActivity(projectId: string): Promise<{ synced: number; reason?: string }> {
  const { data, error } = await supabase.functions.invoke('github-activity', { body: { projectId } });
  if (error) throw new Error('Couldn’t reach GitHub right now.');
  return data as { synced: number; reason?: string };
}
