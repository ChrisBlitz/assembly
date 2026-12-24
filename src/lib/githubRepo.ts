import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';

/**
 * Public activity for one repository, read straight from GitHub's public API.
 * No sign-in and no tokens are involved, so nothing secret ever exists in this app.
 *
 * What this is NOT: proof of who did the work. A repo's commits show what happened in the repo;
 * Assembly's verified contributions (updates, finished tasks, teammate confirmations) are tracked separately
 * and nothing here ever feeds into them.
 *
 * Unauthenticated GitHub allows 60 requests an hour per network, so results are cached on the device and,
 * once the limit is hit, no more requests are made until it resets (stale cached data is shown instead).
 */
export interface RepoCommit { sha: string; message: string; author: string; at: string; url: string }
export interface RepoPull { number: number; title: string; author: string; mergedAt: string; url: string }
export interface RepoActivity {
  fullName: string; description: string | null; language: string | null; stars: number; openIssues: number;
  pushedAt: string | null; url: string; archived: boolean;
  commits: RepoCommit[]; merged: RepoPull[];
  /** When this snapshot was fetched. */
  fetchedAt: number;
  /** True when the live request failed (rate limit / offline) and this is an older cached copy. */
  stale?: boolean;
}

/** "https://github.com/ada/engine", "github.com/ada/engine.git", "ada/engine" → "ada/engine" */
export function parseRepo(raw?: string | null): string | null {
  if (!raw) return null;
  const t = raw.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/^github\.com\//i, '').replace(/\.git$/i, '');
  const [owner, repo] = t.split(/[/?#]/);
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner ?? '') && /^[A-Za-z0-9._-]{1,100}$/.test(repo ?? '') ? `${owner}/${repo}` : null;
}

export class GithubLimitError extends Error {
  resetAt: number;
  constructor(resetAt: number) { super('GitHub rate limit reached'); this.resetAt = resetAt; }
}
export class RepoNotFoundError extends Error { constructor() { super('Repository not found or not public'); } }

const TTL = 30 * 60 * 1000;         // reuse a snapshot for 30 minutes
const cacheKey = (repo: string) => `engineered.gh.repo.${repo.toLowerCase()}`;
let blockedUntil = 0;               // set when GitHub says we're out of requests

async function gh(path: string): Promise<any> {
  if (Date.now() < blockedUntil) throw new GithubLimitError(blockedUntil);
  const res = await fetch(`https://api.github.com${path}`, { headers: { Accept: 'application/vnd.github+json' } });
  if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
    blockedUntil = Number(res.headers.get('x-ratelimit-reset') ?? 0) * 1000 || Date.now() + 15 * 60 * 1000;
    throw new GithubLimitError(blockedUntil);
  }
  if (res.status === 404) throw new RepoNotFoundError();
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return res.json();
}

async function readCache(repo: string): Promise<RepoActivity | null> {
  try { const raw = await AsyncStorage.getItem(cacheKey(repo)); return raw ? (JSON.parse(raw) as RepoActivity) : null; } catch { return null; }
}

export async function fetchRepoActivity(repo: string): Promise<RepoActivity> {
  const cached = await readCache(repo);
  if (cached && Date.now() - cached.fetchedAt < TTL) return cached;
  try {
    const [info, commits, pulls] = await Promise.all([
      gh(`/repos/${repo}`),
      gh(`/repos/${repo}/commits?per_page=6`).catch((e) => { if (e instanceof GithubLimitError) throw e; return []; }), // an empty repo answers 409
      gh(`/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=20`).catch((e) => { if (e instanceof GithubLimitError) throw e; return []; }),
    ]);
    const out: RepoActivity = {
      fullName: info.full_name, description: info.description, language: info.language, stars: info.stargazers_count, openIssues: info.open_issues_count,
      pushedAt: info.pushed_at, url: info.html_url, archived: !!info.archived, fetchedAt: Date.now(),
      commits: (commits as any[]).slice(0, 5).map((c) => ({
        sha: c.sha, message: String(c.commit?.message ?? '').split('\n')[0].slice(0, 120), author: c.author?.login ?? c.commit?.author?.name ?? 'unknown', at: c.commit?.author?.date, url: c.html_url,
      })),
      merged: (pulls as any[]).filter((p) => p.merged_at).slice(0, 4).map((p) => ({ number: p.number, title: String(p.title).slice(0, 120), author: p.user?.login ?? 'unknown', mergedAt: p.merged_at, url: p.html_url })),
    };
    AsyncStorage.setItem(cacheKey(repo), JSON.stringify(out)).catch(() => {});
    return out;
  } catch (e) {
    if (cached && !(e instanceof RepoNotFoundError)) return { ...cached, stale: true }; // rate limited / offline → last known copy, labelled
    throw e;
  }
}

/** Full activity for a project page. */
export function useRepoActivity(raw?: string | null) {
  const repo = parseRepo(raw);
  return useQuery({ queryKey: ['gh-repo', repo], queryFn: () => fetchRepoActivity(repo!), enabled: !!repo, staleTime: TTL, gcTime: 60 * 60 * 1000, retry: 0 });
}

export const lastPushLabel = (iso: string | null) => {
  if (!iso) return null;
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : d < 365 ? `${Math.floor(d / 30)} mo ago` : `${Math.floor(d / 365)} y ago`;
};

// ─────────── Light version for lists (one request, cached for 6 hours) ───────────
export interface RepoMeta { language: string | null; pushedAt: string | null; stars: number }
const META_TTL = 6 * 60 * 60 * 1000;

async function fetchRepoMeta(repo: string): Promise<RepoMeta> {
  const key = `engineered.gh.meta.${repo.toLowerCase()}`;
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) { const c = JSON.parse(raw); if (Date.now() - c.at < META_TTL) return c.meta; }
  } catch { /* ignore */ }
  const info = await gh(`/repos/${repo}`);
  const meta = { language: info.language as string | null, pushedAt: info.pushed_at as string | null, stars: info.stargazers_count as number };
  AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), meta })).catch(() => {});
  return meta;
}

/** Language and last push for a repo — cheap enough to show on cards. Fails quietly. */
export function useRepoMeta(raw?: string | null) {
  const repo = parseRepo(raw);
  return useQuery({ queryKey: ['gh-meta', repo], queryFn: () => fetchRepoMeta(repo!), enabled: !!repo, staleTime: META_TTL, gcTime: META_TTL, retry: 0 });
}
