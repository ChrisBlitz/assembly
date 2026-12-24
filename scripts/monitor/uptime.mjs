// Uptime check for the live site and its Supabase backend. Read-only: plain GET requests with the PUBLIC publishable key
// (the same one every visitor's browser has), no sign-in, nothing written.
//   SITE_URL=https://www.assemblyapp.dev SUPABASE_URL=https://<ref>.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_... node scripts/monitor/uptime.mjs
// Exits 1 if anything is down (after one retry 20 seconds later), so a scheduled GitHub workflow fails and GitHub emails the owner.
const SITE = (process.env.SITE_URL ?? 'https://www.assemblyapp.dev').replace(/\/$/, '');
const SB = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? '';
if (!SB || !KEY) { console.error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.'); process.exit(2); }

const get = async (url, headers = {}) => {
  const t0 = Date.now();
  try { const r = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(15000) }); return { status: r.status, body: await r.text(), ms: Date.now() - t0 }; }
  catch (e) { return { status: 0, body: String(e?.message ?? e), ms: Date.now() - t0 }; }
};
const H = { apikey: KEY };

const CHECKS = [
  ['Home page loads', async () => { const r = await get(`${SITE}/`); return [r.status === 200 && /<title/i.test(r.body), r]; }],
  ['Sign-in page loads', async () => { const r = await get(`${SITE}/sign-in`); return [r.status === 200, r]; }],
  ['Site scripts are served', async () => {
    const home = await get(`${SITE}/`); const src = home.body.match(/src="(\/_expo\/static\/js\/web\/[^"]+\.js)"/)?.[1];
    if (!src) return [false, { ...home, body: 'no script tag found on the home page' }];
    const r = await get(SITE + src); return [r.status === 200 && r.body.length > 1000, r];
  }],
  ['Legal pages load', async () => { const r = await get(`${SITE}/legal/privacy`); return [r.status === 200, r]; }],
  ['Sign-in service (Supabase Auth) is up', async () => { const r = await get(`${SB}/auth/v1/health`, H); return [r.status === 200, r]; }],
  ['Database API (Supabase REST) answers', async () => {
    const r = await get(`${SB}/rest/v1/profiles?select=id&limit=1`, H);
    // Signed out: an empty list (200) or "permission denied" (401/403) both mean the database is up. 5xx or no answer means down.
    return [r.status > 0 && r.status < 500, r];
  }],
];

async function runAll() {
  const failed = [];
  for (const [name, fn] of CHECKS) {
    const [ok, r] = await fn();
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  (HTTP ${r.status || 'no answer'}, ${r.ms} ms)`);
    if (!ok) failed.push(`${name}: HTTP ${r.status || 'no answer'} ${r.status ? '' : r.body.slice(0, 120)}`.trim());
  }
  return failed;
}

let failed = await runAll();
if (failed.length) {
  console.log('\nSomething failed. Trying again in 20 seconds (to ignore a one-off blip)…\n');
  await new Promise((r) => setTimeout(r, 20000));
  failed = await runAll();
}
if (failed.length) {
  console.log(`\nDOWN: ${failed.length} check(s) failed twice:\n- ${failed.join('\n- ')}`);
  console.log('\nWhat to do: open the site yourself. If it is down, check https://www.vercel-status.com and https://status.supabase.com, then the Vercel and Supabase dashboards.');
  process.exit(1);
}
console.log('\nAll checks passed.');
