import { useQuery } from '@tanstack/react-query';

export interface GithubRepo { name: string; description: string | null; stars: number; language: string | null; url: string }
export interface GithubSnapshot {
  repos: number;
  followers: number;
  top: GithubRepo[];
  /** Every non-fork public repo, newest push first — the pool the user picks showcase repos from. */
  all: GithubRepo[];
  /** Commits pushed in the last 30 days (public events only). Undefined if GitHub didn't answer. */
  commits30?: number;
  activeRepos30?: number;
  /** Languages across their non-fork repos, lowercased — used to show which claimed skills are evidenced. */
  languages: string[];
}

/** "github.com/ada", "https://github.com/ada/repo", "@ada" or "ada" → "ada" */
export function githubUsername(raw?: string | null): string | null {
  if (!raw) return null;
  const t = raw.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/^github\.com\//i, '').replace(/^@/, '');
  const name = t.split(/[/?#]/)[0];
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(name) ? name : null;
}

async function fetchGithub(user: string): Promise<GithubSnapshot> {
  const [u, r, ev] = await Promise.all([
    fetch(`https://api.github.com/users/${user}`),
    fetch(`https://api.github.com/users/${user}/repos?per_page=60&sort=pushed`),
    fetch(`https://api.github.com/users/${user}/events/public?per_page=100`).catch(() => null),
  ]);
  if (!u.ok || !r.ok) throw new Error(`GitHub ${u.status}/${r.status}`);
  const profile = await u.json();
  const repos: any[] = await r.json();
  const own = repos.filter((x) => !x.fork);
  const top = [...own]
    .sort((a, b) => b.stargazers_count - a.stargazers_count)
    .slice(0, 3)
    .map((x) => ({ name: x.name, description: x.description, stars: x.stargazers_count, language: x.language, url: x.html_url }));
  const all = own.map((x) => ({ name: x.name, description: x.description, stars: x.stargazers_count, language: x.language, url: x.html_url }));
  const languages = [...new Set(own.map((x) => x.language).filter(Boolean).map((l: string) => l.toLowerCase()))] as string[];

  let commits30: number | undefined;
  let activeRepos30: number | undefined;
  if (ev && ev.ok) {
    const events: any[] = await ev.json();
    const cutoff = Date.now() - 30 * 86400000;
    const pushes = events.filter((e) => e.type === 'PushEvent' && new Date(e.created_at).getTime() >= cutoff);
    commits30 = pushes.reduce((n, e) => n + (e.payload?.size ?? e.payload?.commits?.length ?? 0), 0);
    activeRepos30 = new Set(pushes.map((e) => e.repo?.name)).size;
  }
  return { repos: profile.public_repos, followers: profile.followers, top, all, commits30, activeRepos30, languages };
}

/** Live public stats + top repos. Fails quietly (rate limit / offline) — callers fall back. */
export function useGithub(raw?: string | null) {
  const user = githubUsername(raw);
  return useQuery({
    queryKey: ['github', user],
    queryFn: () => fetchGithub(user!),
    enabled: !!user,
    staleTime: 60 * 60 * 1000,
    retry: 0,
  });
}

/** Does the user's public GitHub show this skill? (language names only — a weak but honest signal) */
export function skillEvidenced(skill: string, languages: string[] | undefined): boolean {
  if (!languages?.length) return false;
  const s = skill.toLowerCase();
  const alias: Record<string, string> = { 'node.js': 'javascript', react: 'javascript', 'react native': 'typescript', swiftui: 'swift', css: 'css', 'c++': 'c++' };
  return languages.includes(s) || languages.includes(alias[s] ?? '__none__');
}
