// Pure rules for GitHub proof of work, shared by the `github-verify` Edge Function and the unit tests.
// No imports, no I/O: given what GitHub said, decide the verdict.

export type GithubRef = { owner: string; repo: string; kind: 'pull' | 'commit'; ref: string };
export type GithubStatus =
  | 'verified' | 'author_mismatch' | 'wrong_repo' | 'before_join' | 'claimed_elsewhere' | 'unlinked' | 'not_github' | 'not_found' | 'error';

// Owner and repo names are limited to what GitHub allows (letters, digits, dot, hyphen, underscore), so a crafted link
// can never add path segments or query parameters to the GitHub API request the server makes with its own token.
const NAME = '([A-Za-z0-9._-]{1,100})';
const PROOF = new RegExp(`^https?://(?:www\\.)?github\\.com/${NAME}/${NAME}/(pull|commit)/([0-9a-f]{1,64})`, 'i');
const REPO = new RegExp(`^(?:https?://)?(?:www\\.)?github\\.com/${NAME}/${NAME}`, 'i');
const dots = (v: string) => /^\.+$/.test(v);   // '.' and '..' are path tricks, not names

/** A pull request or commit link, or null for anything else (issues, repos, other hosts). */
export function parseGithubProof(url: string | null | undefined): GithubRef | null {
  const m = PROOF.exec((url ?? '').trim());
  if (!m || dots(m[1]) || dots(m[2])) return null;
  return { owner: m[1].toLowerCase(), repo: m[2].toLowerCase().replace(/\.git$/, ''), kind: m[3].toLowerCase() as 'pull' | 'commit', ref: m[4].toLowerCase() };
}

/** owner/repo of a repository link, lower-cased. */
export function parseRepo(url: string | null | undefined): { owner: string; repo: string } | null {
  const m = REPO.exec((url ?? '').trim());
  return m && !dots(m[1]) && !dots(m[2]) ? { owner: m[1].toLowerCase(), repo: m[2].toLowerCase().replace(/\.git$/, '') } : null;
}

/** The same canonical form the database uses: owner/repo/pull/123. */
export const canonical = (r: GithubRef) => `${r.owner}/${r.repo}/${r.kind}/${r.ref}`;

/** What GitHub returned about the PR or commit. */
export type Artifact =
  | { found: true; authorId: number | null; authorLogin: string | null; createdAt: string; merged: boolean | null }
  | { found: false; reason: 'not_found' | 'error' };

export type VerdictInput = {
  proofUrl: string | null;
  projectRepoUrl: string | null;   // the project's GitHub repo, if it has one
  linkedGithubId: number | null;   // the GitHub account this person proved via OAuth
  joinedAt: string | null;         // when they joined the team
  artifact?: Artifact;             // omitted when there was nothing to fetch
};
export type Verdict = { status: GithubStatus; login: string | null; merged: boolean | null };

/** A day of slack: work started the day you were accepted still counts. */
const GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * Anti-gaming, in order: the link must be a GitHub PR or commit; you must have proven a GitHub account; it must be in
 * the project's repo (when the project names one); it must exist; its author must be YOUR proven account (not someone
 * else's work, not just a commit you pushed); and it must be made after you joined. "Claimed elsewhere" is decided by the
 * database, which can see every other check-in.
 */
export function decideVerdict(i: VerdictInput): Verdict {
  const proof = parseGithubProof(i.proofUrl);
  if (!proof) return { status: 'not_github', login: null, merged: null };
  if (!i.linkedGithubId) return { status: 'unlinked', login: null, merged: null };
  const repo = parseRepo(i.projectRepoUrl);
  if (repo && (repo.owner !== proof.owner || repo.repo !== proof.repo)) return { status: 'wrong_repo', login: null, merged: null };
  if (!i.artifact) return { status: 'error', login: null, merged: null };
  if (!i.artifact.found) return { status: i.artifact.reason, login: null, merged: null };
  const a = i.artifact;
  if (a.authorId == null || a.authorId !== i.linkedGithubId) return { status: 'author_mismatch', login: a.authorLogin, merged: a.merged };
  if (i.joinedAt && Date.parse(a.createdAt) < Date.parse(i.joinedAt) - GRACE_MS) return { status: 'before_join', login: a.authorLogin, merged: a.merged };
  return { status: 'verified', login: a.authorLogin, merged: a.merged };
}

/** Turns GitHub's REST responses into an Artifact. */
export function artifactFromGithub(kind: 'pull' | 'commit', httpStatus: number, body: unknown): Artifact {
  if (httpStatus === 404 || httpStatus === 422) return { found: false, reason: 'not_found' };
  if (httpStatus < 200 || httpStatus >= 300 || !body || typeof body !== 'object') return { found: false, reason: 'error' };
  const b = body as Record<string, any>;
  if (kind === 'pull') {
    return { found: true, authorId: b.user?.id ?? null, authorLogin: b.user?.login ?? null, createdAt: String(b.created_at ?? ''), merged: !!b.merged_at };
  }
  // A commit's author is the GitHub account its author email belongs to (null when the email isn't on any account).
  return { found: true, authorId: b.author?.id ?? null, authorLogin: b.author?.login ?? null, createdAt: String(b.commit?.author?.date ?? b.commit?.committer?.date ?? ''), merged: null };
}
