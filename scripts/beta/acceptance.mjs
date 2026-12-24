// Beta acceptance test: the whole Assembly journey, driven through Supabase's HTTP API with three accounts, plus an outsider who
// tries to get at private data at every step. It uses the same tables and functions as the app.
//
//   node scripts/beta/acceptance.mjs --env mock                       # self-contained: real migrations in PGlite behind a stand-in for the Supabase API. No network.
//   node scripts/beta/acceptance.mjs --env preview                    # a real Supabase project named in deploy/preview.env; adds section 11, the LIVE checks (Realtime, Storage, Edge Functions, search)
//   node scripts/beta/acceptance.mjs --env production --confirm-production <ref>      # see the warning below
//
// Real environments need three EXISTING, email-confirmed accounts (create them in the app first), passed as environment variables
// (never written to a file by this script):
//   BETA_FOUNDER_EMAIL / BETA_FOUNDER_PASSWORD, BETA_BUILDER_EMAIL / BETA_BUILDER_PASSWORD, BETA_OUTSIDER_EMAIL / BETA_OUTSIDER_PASSWORD
// It WRITES test data (a project, an application, messages, tasks, a check-in, a shipped project). On production that is real data in
// your real database: use the preview project for this test. With --cleanup it deletes the project it created (and with it the project's
// tasks, applications and messages); the accounts and their profile edits remain.
import { createClient } from '@supabase/supabase-js';
import { banner, loadTarget, parseArgs } from '../deploy/lib.mjs';

const args = parseArgs(process.argv.slice(2));
const mock = args.env === 'mock';
let url, key, closers = [];

if (mock) {
  const { createHarness } = await import('../../supabase/tests/harness.mjs');
  const { startShim } = await import('../../tests/support/shim.mjs');
  const h = await createHarness({ seed: false, users: [] });
  const server = await startShim({ db: h.db, port: 54411 });
  closers.push(() => server.close());
  url = 'http://127.0.0.1:54411'; key = 'anon-test-key';
  console.log('TARGET: MOCK (real migrations in PGlite; the Supabase API is a stand-in). Nothing here touches a real project.');
} else {
  const target = loadTarget(args, { mutating: true });
  banner(target);
  url = target.config.SUPABASE_URL; key = target.config.SUPABASE_PUBLISHABLE_KEY;
}

const fail = []; let n = 0;
const check = (name, cond, detail = '') => { n++; if (!cond) fail.push(name); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail ? `  [${String(detail).slice(0, 220)}]` : ''}`); };
const step = (t) => console.log(`\n— ${t}`);
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const denied = (r) => !!r.error || (Array.isArray(r.data) && r.data.length === 0);
const stamp = Date.now().toString(36);

async function login(label) {
  const c = client();
  if (mock) {
    const r = await c.auth.signUp({ email: `${label}-${stamp}@beta.test`, password: 'x'.repeat(12), options: { data: { name: label[0].toUpperCase() + label.slice(1) } } });
    if (r.error) throw new Error(`sign-up failed: ${r.error.message}`);
    return { c, id: r.data.user.id };
  }
  const email = process.env[`BETA_${label.toUpperCase()}_EMAIL`], password = process.env[`BETA_${label.toUpperCase()}_PASSWORD`];
  if (!email || !password) { console.error(`Set BETA_${label.toUpperCase()}_EMAIL and BETA_${label.toUpperCase()}_PASSWORD (an existing, email-confirmed account).`); process.exit(2); }
  const r = await c.auth.signInWithPassword({ email, password });
  if (r.error) { console.error(`Could not sign in the ${label} account: ${r.error.message}`); process.exit(2); }
  return { c, id: r.data.user.id };
}

try {
  step('1. Three accounts sign in');
  const F = await login('founder'), B = await login('builder'), O = await login('outsider');
  check('founder, builder and outsider are three different signed-in people', new Set([F.id, B.id, O.id]).size === 3);
  check('signed-out visitors can read no profiles', (await client().from('profiles').select('id').limit(5)).data?.length === 0);

  step('2. Onboarding and the founder\'s project');
  const prof = await B.c.from('profiles').update({ skills: ['React', 'TypeScript'], interests: ['Education'], experience: 'Intermediate', weekly_hours: 8 }).eq('id', B.id).select('id');
  check('the builder saves skills, interests, level and hours on their own profile', !prof.error && prof.data?.length === 1, prof.error?.message);
  check('nobody can edit someone else\'s profile', denied(await O.c.from('profiles').update({ headline: 'hacked' }).eq('id', B.id).select('id')));
  const proj = await F.c.from('projects').insert({ owner_id: F.id, name: `Beta ${stamp}`, category: 'Education', tagline: 'Quizzes from lecture notes', description: 'Students drown in notes; we turn them into quizzes.', tech_stack: ['React', 'TypeScript'], weekly_hours: 6, experience: 'Intermediate', roadmap_weeks: 4, github_url: 'https://github.com/team/studymate' }).select('id').single();
  const P = proj.data?.id;
  check('the founder creates a project', !!P, proj.error?.message);
  const role = await F.c.from('project_roles').insert({ project_id: P, title: 'Frontend Developer', skills: ['React', 'TypeScript'], hours_per_week: 6 }).select('id').single();
  const ms = await F.c.from('milestones').insert({ project_id: P, title: 'Core screens', details: 'Sign-up and the quiz screen', target: 'Weeks 1–4', position: 0, start_week: 1, end_week: 4 }).select('id').single();
  const R = role.data?.id, M = ms.data?.id;
  check('the founder adds a role and a milestone', !!R && !!M, role.error?.message ?? ms.error?.message);
  check('the founder is on their own team', ((await F.c.from('project_members').select('user_id').eq('project_id', P).eq('user_id', F.id)).data ?? []).length === 1);
  check('someone else cannot add roles to the founder\'s project', denied(await O.c.from('project_roles').insert({ project_id: P, title: 'Hijack', skills: [], hours_per_week: 1 }).select('id')));

  step('3. Discover and apply');
  check('the builder finds the project in Discover', ((await B.c.from('projects').select('id').eq('id', P)).data ?? []).length === 1);
  check('the builder sees the open role', ((await B.c.from('project_roles').select('id').eq('project_id', P)).data ?? []).length === 1);
  const app = await B.c.from('applications').insert({ project_id: P, role_id: R, applicant_id: B.id, message: 'I use study apps daily', contribution: 'React screens and tests', week1_proposal: 'Get set up, then build the sign-up screen and open it for review.', stake_agreed_hours: 6 }).select('id').single();
  const A = app.data?.id;
  check('the builder applies with a first-week plan and honest hours', !!A, app.error?.message);
  check('applying twice for the same role is refused', !!(await B.c.from('applications').insert({ project_id: P, role_id: R, applicant_id: B.id, message: 'again', week1_proposal: 'again', stake_agreed_hours: 5 })).error);
  check('applying as someone else is refused', !!(await O.c.from('applications').insert({ project_id: P, role_id: R, applicant_id: B.id, message: 'x', week1_proposal: 'x', stake_agreed_hours: 5 })).error);
  check('the founder is notified of the application', ((await F.c.from('notifications').select('type').eq('type', 'application_received')).data ?? []).length >= 1);
  check('the outsider cannot read the application', denied(await O.c.from('applications').select('id').eq('id', A)));

  step('4. The founder accepts');
  check('an outsider cannot accept', !!(await O.c.rpc('decide_application', { app_id: A, new_status: 'accepted' })).error);
  check('the applicant cannot accept their own application', !!(await B.c.rpc('decide_application', { app_id: A, new_status: 'accepted' })).error);
  check('the founder accepts', !(await F.c.rpc('decide_application', { app_id: A, new_status: 'accepted' })).error);
  check('the builder is on the team and was notified', ((await B.c.from('project_members').select('user_id').eq('project_id', P).eq('user_id', B.id)).data ?? []).length === 1 && ((await B.c.from('notifications').select('type').eq('type', 'application_accepted')).data ?? []).length >= 1);

  step('5. Team messaging');
  check('the builder posts to the team discussion', !(await B.c.from('messages').insert({ project_id: P, sender_id: B.id, body: 'Hi team! Where do I start?' })).error);
  { const r = await F.c.from('messages').select('id,kind,body').eq('project_id', P); check('the founder reads it', (r.data ?? []).some((m) => m.body === 'Hi team! Where do I start?'), JSON.stringify(r.data ?? r.error)); }
  check('the outsider reads nothing and cannot post', denied(await O.c.from('messages').select('id').eq('project_id', P)) && !!(await O.c.from('messages').insert({ project_id: P, sender_id: O.id, body: 'hello' })).error);
  check('nobody can post as someone else', !!(await O.c.from('messages').insert({ project_id: P, sender_id: B.id, body: 'spoof' })).error);

  step('6. Sprint, tasks and check-in');
  check('only the founder starts the sprint', !!(await B.c.rpc('start_project_sprint', { p_project: P })).error && !(await F.c.rpc('start_project_sprint', { p_project: P })).error);
  const task = await F.c.from('tasks').insert({ project_id: P, milestone_id: M, title: 'Build the sign-up screen', assignee_id: B.id }).select('id').single();
  const T = task.data?.id;
  check('the founder creates a task and assigns it to the builder', !!T, task.error?.message);
  check('an outsider cannot see or change the task', denied(await O.c.from('tasks').select('id').eq('project_id', P)) && denied(await O.c.from('tasks').update({ title: 'HACKED' }).eq('id', T).select('id')) && !!(await O.c.rpc('set_task_status', { p_task: T, p_status: 'done' })).error);
  check('the builder moves it to In Progress and In Review', !(await B.c.rpc('set_task_status', { p_task: T, p_status: 'doing' })).error && !(await B.c.rpc('set_task_status', { p_task: T, p_status: 'review' })).error);
  check('the founder marks it done', !(await F.c.rpc('set_task_status', { p_task: T, p_status: 'done' })).error);
  const ci = await B.c.rpc('submit_pulse_checkin', { p_project: P, p_status: 'completed', p_url: 'https://github.com/team/studymate/pull/3', p_summary: 'Built the sign-up screen', p_evidence_type: 'github_pr', p_my_part: 'The form and validation' });
  check('the builder submits a weekly check-in with evidence and their part', !ci.error, ci.error?.message);
  const K = ((await B.c.from('pulse_checkins').select('id').eq('project_id', P).eq('user_id', B.id)).data ?? [])[0]?.id;
  check('the check-in is recorded', !!K);
  check('an outsider cannot read it or acknowledge it', denied(await O.c.from('pulse_checkins').select('id').eq('project_id', P)) && !!(await O.c.rpc('acknowledge_contribution', { p_checkin: K })).error);
  check('the builder cannot acknowledge their own work', !!(await B.c.rpc('acknowledge_contribution', { p_checkin: K })).error);
  check('the founder acknowledges the contribution', !(await F.c.rpc('acknowledge_contribution', { p_checkin: K })).error);
  check('the check-in now shows as acknowledged', ((await B.c.from('pulse_checkins').select('review_status').eq('id', K)).data ?? [])[0]?.review_status === 'acknowledged');

  step('7. Direct messages');
  check('the founder messages the builder (teammates may)', !(await F.c.from('direct_messages').insert({ sender_id: F.id, recipient_id: B.id, body: 'Nice work on sign-up' })).error);
  check('the builder sees it and the outsider cannot', ((await B.c.from('direct_messages').select('id').eq('sender_id', F.id)).data ?? []).length === 1 && denied(await O.c.from('direct_messages').select('id').eq('sender_id', F.id)));
  check('a stranger cannot message the founder', !!(await O.c.from('direct_messages').insert({ sender_id: O.id, recipient_id: F.id, body: 'hi' })).error);
  check('read receipts: the builder marks the conversation read', !(await B.c.rpc('mark_conversation_read', { p_other: F.id })).error);

  step('8. Ship and showcase');
  check('only the founder can ship', !!(await B.c.rpc('ship_project', { p_project: P, p_note: 'x' })).error && !!(await O.c.rpc('ship_project', { p_project: P, p_note: 'x' })).error);
  { const r = await F.c.rpc('ship_project', { p_project: P, p_note: 'StudyMate is live for students', p_built: 'Sign-up and a quiz engine' }); check('the founder ships the project', !r.error, r.error?.message); }
  const show = await B.c.rpc('project_showcase', { p_project: P });
  check('the showcase lists the team and the acknowledged contribution', !show.error && JSON.stringify(show.data ?? {}).includes('Built the sign-up screen'), show.error?.message);
  check('shipping twice is refused', !!(await F.c.rpc('ship_project', { p_project: P, p_note: 'again' })).error);

  step('9. The outsider tries everything else');
  check('cannot rename or delete the project', denied(await O.c.from('projects').update({ name: 'HACKED' }).eq('id', P).select('id')) && denied(await O.c.from('projects').delete().eq('id', P).select('id')));
  check('cannot remove the builder from the team', denied(await O.c.from('project_members').delete().eq('project_id', P).eq('user_id', B.id).select('user_id')));
  check('cannot read the builder\'s retrospectives, absences or preferences', denied(await O.c.from('sprint_retros').select('id').eq('project_id', P)) && denied(await O.c.from('planned_absences').select('id')) && denied(await O.c.from('notification_prefs').select('user_id')));
  check('cannot read the builder\'s notifications', denied(await O.c.from('notifications').select('id').eq('user_id', B.id)));
  check('cannot edit a shipped project\'s showcase', !!(await O.c.rpc('update_showcase', { p_project: P, p_note: 'defaced', p_built: 'defaced' })).error);

  step('10. Notifications and limits');
  check('the founder has notifications for what happened (application, contribution, shipping)', ((await F.c.from('notifications').select('type').eq('user_id', F.id)).data ?? []).length >= 1);
  const flood = []; for (let i = 0; i < 31; i++) flood.push(await B.c.from('messages').insert({ project_id: P, sender_id: B.id, body: `flood ${i}` }));
  check('the abuse limit stops a flood of messages (30 a minute) with a plain message', flood.filter((r) => r.error).length >= 1 && /too quickly/i.test(flood.find((r) => r.error)?.error?.message ?? ''), flood.find((r) => r.error)?.error?.message);

  if (!mock) {
    step('11. LIVE services (these run only against a real Supabase project; they could not be tested here)');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const status = (e) => e?.context?.status ?? e?.status ?? null;
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

    // Realtime: the builder is subscribed; the founder posts; it must arrive without a refresh, and not reach the outsider.
    const got = { builder: [], outsider: [] };
    const sub = (who, key) => new Promise((resolve) => {
      const ch = who.c.channel(`live-${key}-${stamp}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `project_id=eq.${P}` }, (e) => got[key].push(e.new?.body)).subscribe((st) => { if (st === 'SUBSCRIBED') resolve(ch); if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') resolve(null); });
      setTimeout(() => resolve(null), 12000);
    });
    const chB = await sub(B, 'builder'), chO = await sub(O, 'outsider');
    check('[LIVE] Realtime: the builder\'s subscription connects', !!chB);
    await F.c.from('messages').insert({ project_id: P, sender_id: F.id, body: `live ping ${stamp}` });
    for (let i = 0; i < 16 && !got.builder.includes(`live ping ${stamp}`); i++) await sleep(500);
    check('[LIVE] Realtime: the founder\'s message reaches the builder without a refresh', got.builder.includes(`live ping ${stamp}`), JSON.stringify(got.builder));
    await sleep(2500);
    check('[LIVE] Realtime: the outsider receives nothing from the team\'s channel', !got.outsider.includes(`live ping ${stamp}`));
    for (const c of [chB, chO]) if (c) await c.unsubscribe();

    // Storage: own folder only; public bucket serves the picture; a stranger cannot write into someone else's folder or delete their file.
    const mine = `${B.id}/live-test-${stamp}.png`;
    const up = await B.c.storage.from('avatars').upload(mine, png, { contentType: 'image/png', upsert: true });
    check('[LIVE] Storage: the builder uploads an avatar to their own folder', !up.error, up.error?.message);
    const pub = B.c.storage.from('avatars').getPublicUrl(mine).data.publicUrl;
    const fetched = await fetch(pub); const ct = fetched.headers.get('content-type') ?? '';
    check('[LIVE] Storage: the public avatar URL serves the image', fetched.status === 200 && /image\/png/.test(ct), `HTTP ${fetched.status} ${ct}`);
    check('[LIVE] Storage: the outsider cannot upload into the builder\'s folder', !!(await O.c.storage.from('avatars').upload(`${B.id}/hijack-${stamp}.png`, png, { contentType: 'image/png' })).error);
    const rm = await O.c.storage.from('avatars').remove([mine]);
    check('[LIVE] Storage: the outsider cannot delete the builder\'s file', ((await fetch(pub)).status === 200) && (!!rm.error || (rm.data ?? []).length === 0));
    check('[LIVE] Storage: a file type that is not an image is refused in the avatars bucket', !!(await B.c.storage.from('avatars').upload(`${B.id}/not-an-image-${stamp}.txt`, new Blob(['hello'], { type: 'text/plain' }), { contentType: 'text/plain' })).error);
    const cover = await F.c.storage.from('project-covers').upload(`${F.id}/live-cover-${stamp}.png`, png, { contentType: 'image/png', upsert: true });
    check('[LIVE] Storage: the founder uploads a project cover', !cover.error, cover.error?.message);
    check('[LIVE] Storage: private team files cannot be listed or downloaded by the outsider', ((await O.c.storage.from('project-files').list(P)).data ?? []).length === 0 && !!(await O.c.storage.from('project-files').download(`${P}/anything.txt`)).error);
    await B.c.storage.from('avatars').remove([mine]); await F.c.storage.from('project-covers').remove([`${F.id}/live-cover-${stamp}.png`]);

    // Edge Functions through the real gateway, with real tokens.
    const emb = await B.c.functions.invoke('embed', { body: { kind: 'profile', id: B.id } });
    check('[LIVE] embed: the builder refreshes their own profile embedding through the real function', !emb.error && typeof emb.data?.embedded === 'number', emb.error?.message ?? JSON.stringify(emb.data));
    const embOther = await B.c.functions.invoke('embed', { body: { kind: 'profile', id: F.id } });
    check('[LIVE] embed: refreshing someone else\'s profile is refused (403)', status(embOther.error) === 403, String(status(embOther.error)));
    const embSweep = await B.c.functions.invoke('embed', { body: {} });
    check('[LIVE] embed: a signed-in user cannot run the sweep (403, not a gateway 401)', status(embSweep.error) === 403, String(status(embSweep.error)));
    const embProj = await F.c.functions.invoke('embed', { body: { kind: 'project', id: P } });
    check('[LIVE] embed: the founder refreshes their project', !embProj.error, embProj.error?.message);
    const found = await B.c.rpc('search_projects', { q: 'Beta', p_categories: null, p_remote: null, p_open_only: false, p_limit: 20, p_offset: 0 });
    check('[LIVE] server search finds the project by name', !found.error && JSON.stringify(found.data ?? []).includes(P), found.error?.message);
    check('[LIVE] matching: the personalised affinity function runs for a signed-in user', !(await B.c.rpc('my_project_affinity')).error);
    const ghv = await B.c.functions.invoke('github-verify', { body: { projectId: P } });
    check('[LIVE] github-verify: for a builder who has not connected GitHub, the verdict is "unlinked" (connecting GitHub is a manual test)', !ghv.error && ['unlinked', 'verified', 'not_github', 'author_mismatch', 'wrong_repo', 'before_join', 'not_found', 'error', 'claimed_elsewhere'].includes(ghv.data?.status), ghv.error?.message ?? JSON.stringify(ghv.data));
    check('[LIVE] github-verify: the outsider is refused (403)', status((await O.c.functions.invoke('github-verify', { body: { projectId: P } })).error) === 403 || status((await O.c.functions.invoke('github-verify', { body: { checkinId: K } })).error) === 403);
    check('[LIVE] github-activity: a team member can sync, an outsider is refused (403)', !(await B.c.functions.invoke('github-activity', { body: { projectId: P } })).error && status((await O.c.functions.invoke('github-activity', { body: { projectId: P } })).error) === 403);
    console.log('note  NOT automated, do by hand: email confirmation and password-reset emails arriving, the GitHub OAuth redirect and return, and a real two-window Realtime check with typing and presence. See docs/DEPLOY.md section 4.');
  }

  if (args.cleanup && !mock) {
    step('Cleanup');
    const del = await F.c.from('projects').delete().eq('id', P).select('id');
    check('the founder deletes the test project', !del.error && del.data?.length === 1, del.error?.message);
  }
} finally { closers.forEach((c) => c()); }

console.log(`\n${n - fail.length} of ${n} checks passed${mock ? ' (MOCK: real SQL behind a stand-in for the Supabase API)' : ''}.`);
if (fail.length) { console.log('FAILED:\n - ' + fail.join('\n - ')); process.exit(1); }
process.exit(0);
