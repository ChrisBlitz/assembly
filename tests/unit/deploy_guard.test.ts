import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { databaseUrlProblem, mutationBlock, parseArgs, parseEnvFile, urlProblem, validateConfig } from '../../scripts/deploy/lib.mjs';

const prod = { SUPABASE_PROJECT_REF: 'zyxwvutsrqponmlkjihg', SUPABASE_URL: 'https://zyxwvutsrqponmlkjihg.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc', SITE_URL: 'https://app.example.com', ALLOWED_ORIGINS: 'https://app.example.com' };
const prev = { SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst', SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_def', SITE_URL: 'https://assembly-preview.example.vercel.app', ALLOWED_ORIGINS: 'https://assembly-preview.example.vercel.app', ALLOW_LOCALHOST: 'true' };
const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;

test('good settings pass for both environments', () => {
  assert.deepEqual(validateConfig('production', prod, prev), []);
  assert.deepEqual(validateConfig('preview', prev, prod), []);
});

test('missing or malformed settings are reported, never guessed', () => {
  assert.ok(validateConfig('production', { ...prod, SITE_URL: '' }, undefined).some((e) => /SITE_URL is missing/.test(e)));
  assert.ok(validateConfig('production', { ...prod, SUPABASE_PROJECT_REF: 'short' }, undefined).some((e) => /20-character/.test(e)));
  assert.ok(validateConfig('production', { ...prod, SUPABASE_URL: 'http://zyxwvutsrqponmlkjihg.supabase.co' }, undefined).some((e) => /https/.test(e)));
  assert.ok(validateConfig('production', { ...prod, SUPABASE_URL: 'https://other.supabase.co' }, undefined).some((e) => /must be https:\/\/zyxwvutsrqponmlkjihg/.test(e)));
});

test('a secret key can never be used as the publishable key', () => {
  for (const k of ['sb_secret_abcdef', jwt('service_role'), 'my_service_role_key']) assert.ok(validateConfig('preview', { ...prev, SUPABASE_PUBLISHABLE_KEY: k }, undefined).some((e) => /SECRET/.test(e)), k);
  assert.deepEqual(validateConfig('preview', { ...prev, SUPABASE_PUBLISHABLE_KEY: jwt('anon') }, undefined), []);
  assert.ok(validateConfig('preview', { ...prev, SUPABASE_PUBLISHABLE_KEY: 'random-string' }, undefined).length > 0);
});

test('production origins must be exact https origins that include the site, with no localhost or patterns', () => {
  const p = (over: object) => validateConfig('production', { ...prod, ...over }, undefined);
  assert.ok(p({ ALLOWED_ORIGINS: 'https://other.example.com' }).some((e) => /must include SITE_URL/.test(e)));
  assert.ok(p({ ALLOWED_ORIGINS: 'https://app.example.com,*' }).some((e) => /plain https origin/.test(e)));
  assert.ok(p({ ALLOWED_ORIGINS: 'https://app.example.com/path' }).some((e) => /plain https origin/.test(e)));
  assert.ok(p({ ALLOW_LOCALHOST: 'true' }).some((e) => /ALLOW_LOCALHOST/.test(e)));
  assert.ok(p({ ALLOWED_ORIGIN_PATTERNS: 'https://x-*.vercel.app' }).some((e) => /ALLOWED_ORIGIN_PATTERNS/.test(e)));
  assert.ok(p({ ALLOWED_ORIGINS: 'https://app.example.com,http://localhost:8081' }).length > 0);
  assert.ok(p({ SITE_URL: 'https://app.vercel.app', ALLOWED_ORIGINS: 'https://app.vercel.app' }).some((e) => /vercel\.app/.test(e)));
  assert.deepEqual(p({ SITE_URL: 'https://app.vercel.app', ALLOWED_ORIGINS: 'https://app.vercel.app', ALLOW_VERCEL_APP_SITE: 'true' }), []);
});

test('preview and production may not share a project, a Supabase URL or a site address', () => {
  assert.ok(validateConfig('preview', { ...prev, SUPABASE_PROJECT_REF: prod.SUPABASE_PROJECT_REF, SUPABASE_URL: prod.SUPABASE_URL }, prod).some((e) => /SAME Supabase project/.test(e)));
  assert.ok(validateConfig('preview', { ...prev, SITE_URL: prod.SITE_URL, ALLOWED_ORIGINS: prod.SITE_URL }, prod).some((e) => /same SITE_URL/.test(e)));
});

test('nothing changes without --apply; production also needs its own project ref typed back', () => {
  assert.match(mutationBlock('preview', prev, {}) ?? '', /dry run/);
  assert.equal(mutationBlock('preview', prev, { apply: true }), null);
  assert.match(mutationBlock('production', prod, { apply: true }) ?? '', /--confirm-production zyxwvutsrqponmlkjihg/);
  assert.match(mutationBlock('production', prod, { apply: true, confirmProduction: prev.SUPABASE_PROJECT_REF }) ?? '', /--confirm-production/);
  assert.equal(mutationBlock('production', prod, { apply: true, confirmProduction: prod.SUPABASE_PROJECT_REF }), null);
  assert.match(mutationBlock('production', prod, { confirmProduction: prod.SUPABASE_PROJECT_REF }) ?? '', /dry run/);
});

test('a database URL must name this environment\'s project and not the other\'s', () => {
  const url = (ref: string) => `postgresql://postgres.${ref}:pw@aws-0-eu.pooler.supabase.com:5432/postgres`;
  assert.equal(databaseUrlProblem(url(prev.SUPABASE_PROJECT_REF), prev, prod), null);
  assert.match(databaseUrlProblem(url(prod.SUPABASE_PROJECT_REF), prev, prod) ?? '', /does not name this environment/);
  assert.match(databaseUrlProblem(`${url(prev.SUPABASE_PROJECT_REF)}?x=${prod.SUPABASE_PROJECT_REF}`, prev, prod) ?? '', /OTHER/);
  assert.match(databaseUrlProblem(undefined, prev, prod) ?? '', /DATABASE_URL/);
  assert.match(databaseUrlProblem('postgresql://localhost/postgres', prod, prev) ?? '', /does not name/);
});

test('--url must match the chosen environment', () => {
  assert.equal(urlProblem('https://app.example.com/anything', 'production', prod, prev), null);
  assert.match(urlProblem('https://assembly-preview.example.vercel.app', 'production', prod, prev) ?? '', /on production --url must be/);
  assert.match(urlProblem('https://app.example.com', 'preview', prev, prod) ?? '', /PRODUCTION address/);
  assert.equal(urlProblem('https://assembly-git-x-example.vercel.app', 'preview', prev, prod), null);
  assert.match(urlProblem('not a url', 'preview', prev, prod) ?? '', /full https/);
  assert.match(urlProblem('http://assembly-preview.example.vercel.app', 'preview', prev, prod) ?? '', /https/);
});

test('arguments and settings files parse as documented', () => {
  assert.deepEqual(parseArgs(['--env', 'preview', '--apply', '--from', '046', '--url', 'https://x.y']), { _: [], env: 'preview', apply: true, from: '046', url: 'https://x.y' });
  assert.deepEqual(parseEnvFile('# c\nA=1\n B = "two" \nbad line\nC=\n'), { A: '1', B: 'two', C: '' });
});

test('a script run without --env refuses to start, and one with an unknown environment too', () => {
  for (const argv of [[], ['--env', 'prod'], ['--env', '']]) {
    const r = spawnSync(process.execPath, ['scripts/deploy/check-env.mjs', ...argv], { encoding: 'utf8' });
    assert.equal(r.status, 2, argv.join(' '));
    assert.match(r.stderr, /--env preview/);
  }
});

test('a script run for an environment with no settings file refuses and says how to create one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-empty-'));
  const r = spawnSync(process.execPath, ['scripts/deploy/check-env.mjs', '--env', 'production'], { encoding: 'utf8', env: { ...process.env, ASSEMBLY_DEPLOY_DIR: dir } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /production\.env not found/);
});

test('migrate.mjs without --apply only prints the plan, and with --apply but no confirmation on production it still changes nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-cfg-'));
  const write = (f: string, c: Record<string, string>) => fs.writeFileSync(path.join(dir, f), Object.entries(c).map(([k, v]) => `${k}=${v}`).join('\n'));
  write('production.env', prod); write('preview.env', prev);
  const env = { ...process.env, ASSEMBLY_DEPLOY_DIR: dir, DATABASE_URL: '' };
  const dry = spawnSync(process.execPath, ['scripts/deploy/migrate.mjs', '--env', 'production'], { encoding: 'utf8', env });
  assert.equal(dry.status, 0); assert.match(dry.stdout, /Dry run only/); assert.match(dry.stdout, /048/);
  const unconfirmed = spawnSync(process.execPath, ['scripts/deploy/migrate.mjs', '--env', 'production', '--apply'], { encoding: 'utf8', env });
  assert.equal(unconfirmed.status, 0); assert.match(unconfirmed.stdout, /--confirm-production zyxwvutsrqponmlkjihg/); assert.match(unconfirmed.stdout, /Dry run only/);
  const noPre = spawnSync(process.execPath, ['scripts/deploy/migrate.mjs', '--env', 'preview', '--apply'], { encoding: 'utf8', env, cwd: process.cwd() });
  assert.notEqual(noPre.status, 0); // no saved preflight and no database URL: it must refuse
});

// ───────── database address handling (the "invalid integer value for port" report) ─────────
import { databaseUrlShapeProblem, psqlArgs } from '../../scripts/deploy/lib.mjs';
const REF = 'sohvuzsmqyadmrhkaccz';
const good = `postgresql://postgres.${REF}:abc123def456@aws-0-us-east-2.pooler.supabase.com:5432/postgres`;

test('a well-formed session-pooler address passes the shape check', () => {
  assert.equal(databaseUrlShapeProblem(good), null);
  assert.equal(databaseUrlShapeProblem('postgresql://postgres@127.0.0.1:54501/prod?application_name=x'), null); // local test servers
});

test('the exact mistake: the whole address pasted at the password prompt is recognised, and the message never echoes the address or password', () => {
  const pw = good; // what the password prompt received
  const built = `postgresql://postgres.${REF}:${pw}@aws-0-us-east-2.pooler.supabase.com:5432/postgres`;
  const problem = databaseUrlShapeProblem(built)!;
  assert.match(problem, /address inside an address/);
  assert.match(problem, /paste only the password/);
  assert.ok(!problem.includes('abc123def456') && !problem.includes(REF), 'must not print secrets');
});

test('other malformed addresses are explained in plain words', () => {
  assert.match(databaseUrlShapeProblem('')!, /empty/);
  assert.match(databaseUrlShapeProblem('not a url')!, /not a valid address/);
  assert.match(databaseUrlShapeProblem('https://x.supabase.co')!, /start with postgresql/);
  assert.match(databaseUrlShapeProblem(`postgresql://postgres.${REF}:pw@aws-0-us-east-2.pooler.supabase.com:port/postgres`)!, /not a valid address|port/);
  assert.match(databaseUrlShapeProblem(`postgresql://postgres:pw@aws-0-us-east-2.pooler.supabase.com:5432/postgres`)!, /username must be postgres\.<your 20-character project id>/);
  assert.match(databaseUrlShapeProblem(`postgresql://postgres.${REF}@aws-0-us-east-2.pooler.supabase.com:5432/postgres`)!, /no password/);
  assert.match(databaseUrlShapeProblem(`postgresql://postgres.${REF}:pw@aws-0-us-east-2.pooler.supabase.com:6543/postgres`)!, /5432/);
  assert.match(databaseUrlShapeProblem(`postgresql://postgres:pw@db.${REF}.supabase.co:5432/postgres`)!, /DIRECT connection/);
});

test('every script passes the address to psql as --dbname=…, never as a loose argument', () => {
  const args = psqlArgs(good, ['-c', 'select 1']);
  const pw = decodeURIComponent(new URL(good).password);
  assert.equal(args.length, 3);
  assert.match(args[0], /^--dbname=postgresql:\/\/postgres\./);
  assert.ok(pw && !args.join(' ').includes(pw) && !args.join(' ').includes(new URL(good).password), 'the password must never appear in the arguments (it travels in PGPASSWORD)');
  assert.deepEqual(args.slice(1), ['-c', 'select 1']);
  for (const f of ['scripts/deploy/db.mjs', 'scripts/backup/lib.mjs', 'scripts/backup/backup.mjs']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/\[\s*url\s*,/.test(src), `${f} still passes the address as the first loose argument`);
    assert.ok(/psqlArgs\(/.test(src), `${f} should build psql arguments with psqlArgs`);
  }
});

test('the full check (shape, then project) refuses a malformed address before anything runs', () => {
  const config = { SUPABASE_PROJECT_REF: REF };
  assert.match(databaseUrlProblem(undefined, config, undefined)!, /not set/);
  assert.match(databaseUrlProblem(`postgresql://postgres.${REF}:${good}@aws-0-us-east-2.pooler.supabase.com:5432/postgres`, config, undefined)!, /address inside an address/);
  assert.equal(databaseUrlProblem(good, config, { SUPABASE_PROJECT_REF: 'zyxwvutsrqponmlkjihg' }), null);
});

// ───────── the password prompt ─────────
import { buildDatabaseUrl, collectPassword, passwordProblem, poolerHostProblem } from '../../scripts/deploy/lib.mjs';

test('the address is built from public settings plus the password, and any password character is safe', () => {
  const u = buildDatabaseUrl({ ref: 'sohvuzsmqyadmrhkaccz', host: 'aws-0-us-east-2.pooler.supabase.com', password: 'p@ss/w:rd#1' });
  assert.equal(u, 'postgresql://postgres.sohvuzsmqyadmrhkaccz:p%40ss%2Fw%3Ard%231@aws-0-us-east-2.pooler.supabase.com:5432/postgres');
  assert.equal(databaseUrlShapeProblem(u), null);
  assert.equal(new URL(u).password, 'p%40ss%2Fw%3Ard%231');
});

test('what is typed at the password prompt is checked: a pasted address, spaces, nothing', () => {
  assert.equal(passwordProblem('0123456789abcdef0123456789abcdef'), null);
  for (const bad of ['', '   ', 'postgresql://postgres.x:y@aws-0-us-east-2.pooler.supabase.com:5432/postgres', 'x@aws-0-us-east-2.pooler.supabase.com', 'two words', 'x'.repeat(300)]) assert.ok(passwordProblem(bad), JSON.stringify(bad).slice(0, 40));
  assert.match(passwordProblem('postgresql://a:b@c:5432/d')!, /whole connection string/);
  assert.equal(poolerHostProblem('aws-0-us-east-2.pooler.supabase.com'), null);
  for (const bad of ['', 'db.abc.supabase.co', 'evil.com', 'aws-0-us-east-2.pooler.supabase.com.evil.com']) assert.ok(poolerHostProblem(bad), bad);
});

test('the password prompt re-asks up to three times, accepts a real password, and stops cleanly with no terminal', () => {
  const said: string[] = [];
  const fake = (answers: (string | null)[]) => { let i = 0; return () => (i < answers.length ? answers[i++] : ''); };
  assert.deepEqual(collectPassword(fake(['abcdef0123456789abcdef0123456789']), (m) => said.push(m)), { password: 'abcdef0123456789abcdef0123456789' });
  const whole = 'postgresql://postgres.x:y@aws-0-us-east-2.pooler.supabase.com:5432/postgres';
  assert.deepEqual(collectPassword(fake([whole, '', 'goodpassword']), (m) => said.push(m)), { password: 'goodpassword' });
  assert.ok(said.some((m) => /whole connection string/.test(m)) && said.some((m) => /Nothing was entered/.test(m)));
  assert.deepEqual(collectPassword(fake([whole, whole, whole])), { error: 'Three tries. Nothing was run.' });
  assert.match(collectPassword(fake([null]))['error']!, /No terminal/);
  assert.ok(said.every((m) => !m.includes('goodpassword') && !m.includes('y@aws')), 'never echoes what was typed');
});

test('with no DATABASE_URL and no terminal, a real script stops and says so (it never hangs or guesses)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-tty-'));
  fs.writeFileSync(path.join(dir, 'preview.env'), Object.entries({ ...prev, SUPABASE_POOLER_HOST: 'aws-0-us-east-2.pooler.supabase.com' }).map(([k, v]) => `${k}=${v}`).join('\n'));
  const env = { ...process.env, ASSEMBLY_DEPLOY_DIR: dir }; delete env.DATABASE_URL;
  const r = spawnSync(process.execPath, ['scripts/deploy/preflight.mjs', '--env', 'preview', '--fresh'], { encoding: 'utf8', env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(r.status, 2);
  assert.match(r.stderr + r.stdout, /No terminal to ask for the password/);
});
