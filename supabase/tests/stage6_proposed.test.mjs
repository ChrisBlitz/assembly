// Checks for proposed migration 052 (supabase/proposed/052_revoke_unneeded_privileges.sql), applied on top of the real migrations.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob'] });
const { check, denied, done } = reporter('stage6_proposed.test');
const SQL = fs.readFileSync(new URL('../proposed/052_revoke_unneeded_privileges.sql', import.meta.url), 'utf8');
const priv = async (role, p) => (await su(`select c.relname t from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v') and has_table_privilege('${role}', c.oid, '${p}') order by 1`)).map((r) => r.t);

const before = { anonSelect: (await priv('anon', 'select')).length, authTruncate: (await priv('authenticated', 'truncate')).length };
check('G0 (before) signed-out and signed-in roles hold the broad default rights: the finding', before.anonSelect > 30 && before.authTruncate > 30, JSON.stringify(before));
await db.exec(SQL);
await db.exec(SQL);
check('G1 the file can be run twice', true);

const anyAnon = []; for (const p of ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) anyAnon.push(...(await priv('anon', p)));
check('G2 signed-out visitors (anon) hold no right on any table or view', anyAnon.length === 0, anyAnon.slice(0, 5).join(','));
const seqs = `(select c.oid from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='S' offset 0) s`;
const seqAnon = (await su(`select count(*)::int n from ${seqs} where has_sequence_privilege('anon', s.oid, 'usage') or has_sequence_privilege('anon', s.oid, 'select') or has_sequence_privilege('anon', s.oid, 'update')`))[0].n;
check('G3 signed-out visitors hold no right on any sequence, while signed-in people keep theirs', seqAnon === 0 && (await su(`select count(*)::int n from ${seqs} where has_sequence_privilege('authenticated', s.oid, 'usage')`))[0].n >= 2);
check('G4 signed-in people hold no truncate, references or trigger right', (await priv('authenticated', 'truncate')).length + (await priv('authenticated', 'references')).length + (await priv('authenticated', 'trigger')).length === 0);

// Every right a policy depends on must still be there: for each policy command that applies to signed-in people, the matching privilege remains.
const pols = await su(`select tablename t, cmd, roles::text r from pg_policies where schemaname='public'`);
const missing = [];
for (const p of pols) {
  if (!/authenticated|public/.test(p.r)) continue;
  for (const c of (p.cmd === 'ALL' ? ['select', 'insert', 'update', 'delete'] : [p.cmd.toLowerCase()])) {
    const ok = (await su(`select has_table_privilege('authenticated', 'public.${p.t}', '${c}') ok`))[0].ok; if (!ok) missing.push(`${p.t}:${c}`);
  }
}
check('G5 every right that a policy relies on is still granted to signed-in people', missing.length === 0, missing.slice(0, 6).join(', ') + ` (${pols.length} policies checked)`);

// The app: every direct table operation in the source needs its privilege to remain.
const need = new Map(); const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : /\.tsx?$/.test(e.name) ? [d + '/' + e.name] : []));
for (const f of walk(new URL('../../src', import.meta.url).pathname)) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\.from\(\s*['"]([a-z_]+)['"]\s*\)/g)) {
    let tail = s.slice(m.index + m[0].length, m.index + m[0].length + 400); const cut = tail.search(/\.from\(|;\s*\n/); if (cut >= 0) tail = tail.slice(0, cut);
    for (const op of ['select', 'insert', 'update', 'delete']) if (new RegExp('\\.' + op + '\\(').test(tail)) (need.get(m[1]) ?? need.set(m[1], new Set()).get(m[1])).add(op);
    if (/\.upsert\(/.test(tail)) { const set = need.get(m[1]) ?? need.set(m[1], new Set()).get(m[1]); set.add('insert'); if (!/ignoreDuplicates/.test(tail)) set.add('update'); }
  }
}
const lost = [];
for (const [t, ops] of need) { const exists = (await su(`select to_regclass('public.${t}') is not null ex`))[0].ex; if (!exists) continue; for (const op of ops) if (!(await su(`select has_table_privilege('authenticated', 'public.${t}', '${op}') ok`))[0].ok) lost.push(`${t}:${op}`); }
check('G6 every table operation the web app makes directly is still allowed (read from the source code)', lost.length === 0, `${need.size} tables checked` + (lost.length ? '; lost: ' + lost.join(', ') : ''));

// Behaviour through the real role switch (what the API does)
check('G7 a signed-out visitor now gets a permission error, not just an empty list', denied(await as('anon', `select * from projects limit 1`)) && denied(await as('anon', `insert into profiles (id, handle, name) values (gen_random_uuid(), 'x', 'X')`)));
check('G8 a signed-in person cannot truncate any table', denied(await as('alice', `truncate table messages`)) && denied(await as('alice', `truncate table profiles cascade`)));
const mine = await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1, 'Kiln', 'Software', 't', 'd') returning id`, [U.alice]);
check('G9 normal signed-in use still works: alice can create a project, read it and update it', !mine.err && (await as('alice', `select id from projects where name='Kiln'`)).rows?.length === 1 && !(await as('alice', `update projects set tagline='new' where name='Kiln'`)).err);
check('G10 and the owner role (SQL editor, triggers, security-definer functions) is unaffected', (await su(`select count(*)::int n from projects`))[0].n === 1);
done();
