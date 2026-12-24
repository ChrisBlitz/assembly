// Pulls each member's real pull requests and commits in the project's repository from GitHub and stores the counts.
//   POST { projectId }   (team members only)
// Only members who proved their GitHub account through OAuth are counted; nothing is taken from typed-in usernames.
import { parseRepo } from '../_shared/githubProof.ts';
import { admin, caller, fail, github, isUuid, json, serve } from '../_shared/http.ts';

const count = (r: { status: number; body: unknown }) => (r.status === 200 ? Number((r.body as { total_count?: number })?.total_count ?? 0) : null);

serve(async (req) => {
  const me = await caller(req);
  if (!me) return json({ error: 'Sign in first' }, 401);
  const { projectId } = await req.json().catch(() => ({}));
  if (!isUuid(projectId)) return json({ error: 'projectId is required' }, 400);
  const db = admin();

  const { data: members, error } = await db.rpc('github_activity_context', { p_project: projectId, p_caller: me.id });
  if (error) return fail('github-activity', error);
  if (members?.length && !members[0].allowed) return json({ error: 'Only the team can sync this' }, 403);
  if (!members?.length) {
    const { data: m } = await db.from('project_members').select('user_id').eq('project_id', projectId).eq('user_id', me.id).maybeSingle();
    return m ? json({ synced: 0, reason: 'Nobody on the team has connected GitHub yet' }) : json({ error: 'Only the team can sync this' }, 403);
  }
  const repo = parseRepo(members[0].repo_url);
  if (!repo) return json({ synced: 0, reason: 'Add the project’s GitHub repository first' });

  // Cool-down: GitHub's search API allows about 30 calls a minute for the whole token, so one project can't use it up by refreshing repeatedly.
  const { data: last } = await db.from('github_activity').select('synced_at').eq('project_id', projectId).order('synced_at', { ascending: false }).limit(1).maybeSingle();
  if (last?.synced_at && Date.now() - Date.parse(last.synced_at) < 60_000) return json({ synced: 0, reason: 'Synced a moment ago' });

  let synced = 0;
  for (const m of members) {
    const q = `repo:${repo.owner}/${repo.repo}+type:pr+author:${encodeURIComponent(m.login)}`;
    const [opened, merged, latest, commits] = await Promise.all([
      github(`/search/issues?q=${q}&per_page=1`),
      github(`/search/issues?q=${q}+is:merged&per_page=1`),
      github(`/search/issues?q=${q}&sort=created&order=desc&per_page=1`),
      github(`/repos/${repo.owner}/${repo.repo}/commits?author=${encodeURIComponent(m.login)}&per_page=100&since=${encodeURIComponent(new Date(m.joined_at).toISOString())}`),
    ]);
    const o = count(opened), mg = count(merged);
    if (o == null || mg == null) continue; // rate-limited or repo is private to us: keep the last good numbers
    const lastUrl = ((latest.body as { items?: { html_url?: string }[] })?.items ?? [])[0]?.html_url ?? null;
    const commitCount = commits.status === 200 && Array.isArray(commits.body) ? commits.body.length : 0;
    const { error: e } = await db.rpc('record_github_activity', { p_project: projectId, p_user: m.user_id, p_login: m.login, p_opened: o, p_merged: mg, p_commits: commitCount, p_last: lastUrl });
    if (!e) synced++;
  }
  return json({ synced });
});
