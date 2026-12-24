// Restores a backup INTO A SEPARATE, EMPTY project whose schema was already built from the migrations, then proves it by comparing counts.
//   DATABASE_URL='…target project…' node scripts/backup/restore.mjs --env preview --from backups/<folder>              # dry run: checks only
//   DATABASE_URL='…' node scripts/backup/restore.mjs --env preview --from backups/<folder> --apply                    # restores
//   … add --with-files (needs SUPABASE_SERVICE_ROLE_KEY of the TARGET project for this run) to upload the saved files
//   … --compare   only compare the target's counts with the backup's manifest (no restore)
// Safety: dry run by default; the target must name this environment's project; it must hold NO users or projects yet; on production it also
// needs --confirm-production <ref>. It never deletes anything. To restore into a project that has data, make a new empty project instead.
import fs from 'node:fs';
import path from 'node:path';
import { COUNT_TABLES, ROOT, banner, databaseUrl, loadTarget, parseArgs, pgEnv, psqlArgs, readManifest, rows, run, tool } from './lib.mjs';
import { mutationBlock } from '../deploy/lib.mjs';

const args = parseArgs(process.argv.slice(2));
if (!args.from) { console.error('Add --from backups/<folder>'); process.exit(2); }
const t = loadTarget(args, { mutating: true });
banner(t);
const dir = path.resolve(args.from);
const m = readManifest(dir);
const url = databaseUrl(t);
const psql = tool('psql'), pgRestore = tool('pg_restore');
const count = (tbl) => Number(rows(psql, url, `select count(*) from ${tbl}`)[0][0]);

function compare() {
  let bad = 0;
  for (const tbl of COUNT_TABLES) {
    const want = m.counts[tbl]; if (want === null || want === undefined) continue;
    let got; try { got = count(tbl); } catch (e) { got = `error: ${String(e.message).slice(0, 60)}`; }
    const ok = got === want; if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${tbl.padEnd(28)} backup ${String(want).padStart(6)}   restored ${got}`);
  }
  return bad;
}
if (args.compare) { const bad = compare(); console.log(bad ? `\n${bad} table(s) differ.` : '\nEvery table has the same number of rows as the backup.'); process.exit(bad ? 1 : 0); }

// ── Checks before anything is written ──
const problems = [];
// Every table the backup holds data for must exist in the target (that is what proves the structure was built from the migrations).
const toc = ['auth.dump', 'public.dump'].map((f) => run(pgRestore, ['--list', path.join(dir, f)])).join('\n');
const needed = [...toc.matchAll(/TABLE DATA (\w+) (\w+) /g)].map((x) => `${x[1]}.${x[2]}`);
const absent = needed.filter((tbl) => rows(psql, url, `select to_regclass('${tbl}') is null`)[0][0] === 't');
if (absent.length) problems.push(`the target is missing ${absent.length} table(s) the backup needs (for example ${absent[0]}). Build its structure first: migrate.mjs --env ${t.env} --full`);
try {
  const status = rows(psql, url, fs.readFileSync(path.join(ROOT, 'supabase/check_migrations.sql'), 'utf8').replace(/;\s*$/, ''));
  const notDone = status.filter((r) => !/✅|applied|done/i.test(r[1]));
  if (notDone.length) console.log(`warn ${notDone.length} migration(s) are not fully applied on the target (${notDone.map((r) => r[0].slice(0, 3)).join(', ')}). The restore can continue, but build the structure completely before using this project.`);
} catch { /* the status query is advisory here */ }
for (const tbl of ['public.profiles', 'public.projects', 'auth.users']) { try { if (count(tbl) > 0) problems.push(`${tbl} already has rows. Restore only into an EMPTY project (create a new one); this tool never deletes data`); } catch { problems.push(`cannot read ${tbl}`); } }
if (m.projectRef === t.ref) problems.push('the backup was taken from THIS project. Restore into a different one (the point is a second copy)');
for (const p of problems) console.log(`FAIL ${p}`);
if (problems.length) process.exit(1);
console.log('ok   the target has the full structure, is empty, and is a different project from the backup\'s');
const block = mutationBlock(t.env, t.config, args);
if (block) { console.log(`\n${block}. Nothing was changed.`); process.exit(0); }

// ── Restore ──
// Foreign keys and triggers are switched off for this session only, so rows can load in any order and the app's own triggers
// (notifications, timeline...) do not fire again for history that already happened.
const env = pgEnv(url, { extra: { PGOPTIONS: '-c session_replication_role=replica' } });
for (const f of ['auth.dump', 'public.dump']) {
  console.log(`restoring ${f} …`);
  run(pgRestore, ['--data-only', '--no-owner', '--no-privileges', '--exit-on-error', ...psqlArgs(url), path.join(dir, f)], { env });
}
if (args.withFiles) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY; if (!key) { console.error('--with-files needs SUPABASE_SERVICE_ROLE_KEY (of the TARGET project) set for this run'); process.exit(2); }
  const items = fs.existsSync(path.join(dir, 'files.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'files.json'), 'utf8')) : [];
  let up = 0;
  for (const i of items) {
    const res = await fetch(`${t.config.SUPABASE_URL}/storage/v1/object/${i.bucket}/${i.name.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, apikey: key, 'x-upsert': 'true', 'Content-Type': 'application/octet-stream' }, body: fs.readFileSync(path.join(dir, 'files', i.bucket, i.name)) });
    if (!res.ok) { console.error(`FAIL uploading ${i.bucket}/${i.name}: HTTP ${res.status}`); process.exit(1); }
    up++;
  }
  console.log(`ok   ${up} files uploaded`);
}
console.log('\nComparing the restored project with the backup:');
const bad = compare();
console.log(bad ? `\nRESTORE NOT VERIFIED: ${bad} table(s) differ. Do not use this project.` : '\nRESTORE VERIFIED: every table has the same number of rows as the backup.\nStill to check by hand: sign in as a real user (their password hash was restored), open a project, load a picture. See docs/RECOVERY.md.');
process.exit(bad ? 1 : 0);
