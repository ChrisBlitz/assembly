import { useQuery } from '@tanstack/react-query';
import { githubUsername } from '@/lib/github';

/**
 * An optional hint for reviewers: when a contribution links a GitHub pull request or commit and the contributor has connected their
 * GitHub, check (from GitHub's public API) who opened the PR / authored the commit, and say whether it matches.
 *
 * It is a hint, not proof, and it is never stored or used for the badge: the person reviewing still decides. People who don't use
 * GitHub are unaffected (no hint is shown). Unauthenticated GitHub allows 60 requests an hour per network; on any failure we show nothing.
 */
export type GithubLink = { kind: 'pull'; owner: string; repo: string; number: number } | { kind: 'commit'; owner: string; repo: string; sha: string };

export function parseGithubLink(url?: string | null): GithubLink | null {
  if (!url) return null;
  const m = /^https:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})\/(pull|commit)\/([A-Za-z0-9]+)/i.exec(url.trim());
  if (!m) return null;
  const [, owner, repo, kind, id] = m;
  if (kind.toLowerCase() === 'pull') return /^\d+$/.test(id) ? { kind: 'pull', owner, repo, number: Number(id) } : null;
  return /^[0-9a-f]{7,40}$/i.test(id) ? { kind: 'commit', owner, repo, sha: id } : null;
}

export type AuthorCheck = { author: string; matches: boolean | null };

/** Compare the GitHub author with the contributor's linked account. `matches` is null when they haven't linked one. */
export function compareAuthor(author: string | null | undefined, linked: string | null | undefined): AuthorCheck | null {
  if (!author) return null;
  const mine = githubUsername(linked);
  return { author, matches: mine ? mine.toLowerCase() === author.toLowerCase() : null };
}

async function fetchAuthor(link: GithubLink): Promise<string | null> {
  const path = link.kind === 'pull' ? `pulls/${link.number}` : `commits/${link.sha}`;
  const res = await fetch(`https://api.github.com/repos/${link.owner}/${link.repo}/${path}`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) return null;
  const j: any = await res.json();
  return (link.kind === 'pull' ? j?.user?.login : j?.author?.login) ?? null;
}

export function useGithubAuthor(url: string | undefined, linkedGithub: string | undefined, enabled = true) {
  const link = parseGithubLink(url);
  return useQuery({
    queryKey: ['gh-author', url ?? ''], enabled: !!link && enabled, staleTime: 6 * 3_600_000, gcTime: 24 * 3_600_000, retry: 0,
    queryFn: async () => compareAuthor(await fetchAuthor(link!).catch(() => null), linkedGithub),
  });
}
