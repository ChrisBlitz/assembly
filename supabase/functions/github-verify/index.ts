// Checks a check-in's GitHub link against GitHub itself and records the verdict (see _shared/githubProof.ts).
//   POST { checkinId }   or   POST { projectId }  (your latest check-in on that project)
// Allowed for the person who submitted it, and for anyone who may review it (founder, established teammates).
import { artifactFromGithub, canonical, decideVerdict, parseGithubProof } from '../_shared/githubProof.ts';
import { admin, caller, fail, github, isUuid, json, serve } from '../_shared/http.ts';

serve(async (req) => {
  const me = await caller(req);
  if (!me) return json({ error: 'Sign in first' }, 401);
  const db = admin();
  const body = await req.json().catch(() => ({}));

  let checkinId: string | undefined = isUuid(body?.checkinId) ? body.checkinId : undefined;
  if (!checkinId && isUuid(body?.projectId)) {
    const { data } = await db.from('pulse_checkins').select('id').eq('project_id', body.projectId).eq('user_id', me.id)
      .order('cycle_start', { ascending: false }).limit(1).maybeSingle();
    checkinId = data?.id;
  }
  if (!checkinId) return json({ error: 'No check-in to verify' }, 404);

  const { data: rows, error } = await db.rpc('github_check_context', { p_checkin: checkinId, p_caller: me.id });
  const ctx = rows?.[0];
  if (error || !ctx) return json({ error: 'Check-in not found' }, 404);
  if (!ctx.allowed) return json({ error: 'Only the author or a reviewer can check this' }, 403);

  // Checked in the last 20 seconds: return that verdict instead of asking GitHub again (protects the shared GitHub rate limit).
  const { data: prev } = await db.from('pulse_checkins').select('github_status, github_login, github_merged, github_checked_at').eq('id', checkinId).maybeSingle();
  if (prev?.github_status && prev.github_checked_at && Date.now() - Date.parse(prev.github_checked_at) < 20_000) {
    return json({ status: prev.github_status, login: prev.github_login, merged: prev.github_merged, cached: true });
  }

  const proof = parseGithubProof(ctx.proof_url);
  let artifact;
  if (proof && ctx.github_id) {
    const path = proof.kind === 'pull' ? `/repos/${proof.owner}/${proof.repo}/pulls/${proof.ref}` : `/repos/${proof.owner}/${proof.repo}/commits/${proof.ref}`;
    try { const r = await github(path); artifact = artifactFromGithub(proof.kind, r.status, r.body); }
    catch { artifact = { found: false as const, reason: 'error' as const }; }
  }
  const verdict = decideVerdict({ proofUrl: ctx.proof_url, projectRepoUrl: ctx.repo_url, linkedGithubId: ctx.github_id ? Number(ctx.github_id) : null, joinedAt: ctx.joined_at, artifact });
  const { data: status, error: recErr } = await db.rpc('record_github_check', {
    p_checkin: checkinId, p_status: verdict.status, p_login: verdict.login, p_merged: verdict.merged, p_canonical: proof ? canonical(proof) : null,
  });
  if (recErr) return fail('github-verify', recErr);
  return json({ status, login: verdict.login, merged: verdict.merged });
});
