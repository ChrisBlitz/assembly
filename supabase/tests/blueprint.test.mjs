// The project blueprint (migration 024): limits on title, pitch and problem; MVP scope; tool links; a sprint of at most 30 days; at most 4 roles.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: true });
const { check, denied, done } = reporter('blueprint.test');

const words = (n) => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');
const mk = (who, over = {}) => {
  const f = { name: 'StudyMate', tagline: 'Notes into quizzes', description: 'Students lose hours rewriting notes. We turn them into quizzes.', ...over };
  return as(who, `insert into projects (owner_id, name, category, tagline, description, mvp_in, mvp_out, figma_url, discord_url, sprint_ends_on) values ($1,$2,'Software',$3,$4,$5,$6,$7,$8,$9) returning id`,
    [U[who], f.name, f.tagline, f.description, f.mvp_in ?? '', f.mvp_out ?? '', f.figma_url ?? null, f.discord_url ?? null, f.sprint_ends_on ?? null]);
};
const plus = (d) => `${new Date(Date.now() + d * 86400000).toISOString().slice(0, 10)}`;

console.log('\n— limits');
check('L1 a normal blueprint is accepted, with MVP scope and tool links', !!(await mk('alice', { mvp_in: 'Upload notes, get a quiz', mvp_out: 'Mobile app, payments', figma_url: 'https://figma.com/file/abc', discord_url: 'https://discord.gg/xyz' })).rows[0]?.id);
check('L2 a title over 60 characters is refused; exactly 60 is fine', denied(await mk('alice', { name: 'x'.repeat(61) })) && !(await mk('alice', { name: 'x'.repeat(60) })).err);
check('L3 a pitch over 140 characters is refused; exactly 140 is fine', denied(await mk('alice', { tagline: 'x'.repeat(141) })) && !(await mk('alice', { tagline: 'x'.repeat(140) })).err);
check('L4 a problem and solution over 300 words is refused; exactly 300 is fine', denied(await mk('alice', { description: words(301) })) && !(await mk('alice', { description: words(300) })).err);
check('L5 MVP text is capped at 600 characters each', denied(await mk('alice', { mvp_in: 'x'.repeat(601) })) && denied(await mk('alice', { mvp_out: 'x'.repeat(601) })));
check('L6 tool links must be https and short', denied(await mk('alice', { figma_url: 'http://figma.com/x' })) && denied(await mk('alice', { discord_url: 'javascript:alert(1)' })) && denied(await mk('alice', { figma_url: 'https://x.io/' + 'a'.repeat(300) })));

console.log('\n— sprint end date');
check('S1 the founder can pick any end date up to 30 days out, or none', !(await mk('bob', { sprint_ends_on: plus(14) })).err && !(await mk('bob', { sprint_ends_on: plus(30) })).err && !(await mk('bob', {})).err);
check('S2 more than 30 days out is refused, and so is a date in the past', denied(await mk('bob', { sprint_ends_on: plus(31) })) && denied(await mk('bob', { sprint_ends_on: plus(-2) })));
const P = (await mk('carol', { sprint_ends_on: plus(10) })).rows[0].id;
check('S3 the owner can move the end date within the window, not beyond it, and nobody else can', !(await as('carol', `update projects set sprint_ends_on=$2 where id=$1`, [P, plus(20)])).err && denied(await as('carol', `update projects set sprint_ends_on=$2 where id=$1`, [P, plus(45)])) && (await as('dave', `update projects set sprint_ends_on=$2 where id=$1 returning id`, [P, plus(5)])).rows.length === 0);

console.log('\n— editing and older projects');
check('E1 an older project with a long pitch or description can still be edited for other reasons; changing those fields obeys the new limits', await (async () => {
  await su(`alter table projects disable trigger a_guard_project_blueprint`); // simulates a project posted before these rules existed
  const old = (await su(`insert into projects (owner_id, name, category, tagline, description) values ($1,$2,'Software',$3,$4) returning id`, [U.erin, 'Old project', 't'.repeat(180), words(400)]))[0].id;
  await su(`alter table projects enable trigger a_guard_project_blueprint`);
  return !(await as('erin', `update projects set recruiting=false where id=$1`, [old])).err && denied(await as('erin', `update projects set tagline=$2 where id=$1`, [old, 't'.repeat(150)])) && !(await as('erin', `update projects set tagline=$2 where id=$1`, [old, 'A short pitch'])).err && denied(await as('erin', `update projects set description=$2 where id=$1`, [old, words(350)]));
})());

console.log('\n— roles');
const RP = (await mk('alice', { name: 'Four roles' })).rows[0].id;
const role = (t) => as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,$2,'{React}',6)`, [RP, t]);
check('R1 a project can have up to 4 roles', !(await role('A')).err && !(await role('B')).err && !(await role('C')).err && !(await role('D')).err);
check('R2 a fifth role is refused', /up to 4 roles/.test((await role('E')).err ?? ''));
check('R3 removing a role makes room again', !(await as('alice', `delete from project_roles where project_id=$1 and title='D'`, [RP])).err && !(await role('E')).err);
check('R4 one insert with five roles at once is refused as well', await (async () => { const P5 = (await mk('bob', { name: 'Five at once' })).rows[0].id; return denied(await as('bob', `insert into project_roles (project_id, title) values ($1,'a'),($1,'b'),($1,'c'),($1,'d'),($1,'e')`, [P5])); })());
check('X1 every table still has Row Level Security', (await su(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length === 0);
done();
