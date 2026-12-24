// Proposed migration 056, last part: a new account's starting @handle comes from the person's name, never from their email address.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, su } = await createHarness({ seed: false, users: ['alice'] });
const { check, done } = reporter('handles_proposed.test');
if (process.env.WITHOUT_056 !== '1') await db.exec(fs.readFileSync(new URL('../proposed/056_drafts_and_archive.sql', import.meta.url), 'utf8'));
const mk = async (id, email, meta) => { await su(`insert into auth.users (id, email, raw_user_meta_data) values ($1,$2,$3)`, [id, email, JSON.stringify(meta)]); return (await su(`select handle, name from profiles where id = $1`, [id]))[0]; };
const ID = (n) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;

const a = await mk(ID(1), 'secret.mailbox77@test.dev', { name: 'Dana Whitfield' });
check('H1 the handle comes from the name, and nothing from the email address appears in it', a.handle === 'danawhitfield' && !/secret|mailbox|77/.test(a.handle), a.handle);
check('H2 the name is kept as typed', a.name === 'Dana Whitfield');
const b = await mk(ID(2), 'other@test.dev', { name: 'Dana Whitfield' });
check('H3 a second person with the same name gets a different handle (a number is added), still 20 characters or fewer', /^danawhitfield\d{4}$/.test(b.handle) && b.handle.length <= 20, b.handle);
const c = await mk(ID(3), 'private.person@test.dev', { full_name: 'Ana Souza' });
check('H4 a Google-style sign-up (full_name) gets a handle from that name', c.handle === 'anasouza' && c.name === 'Ana Souza', JSON.stringify(c));
const d = await mk(ID(4), 'hidden.name@test.dev', {});
check('H5 with no name at all, the handle is "builder…" and the name is "New builder" (never the email)', /^builder\d{0,4}$/.test(d.handle) && d.name === 'New builder' && !/hidden/.test(d.handle + d.name), JSON.stringify(d));
const e = await mk(ID(5), 'x@test.dev', { name: '李小龙 007' });
check('H6 a name without Latin letters still gets a valid handle', /^builder\d{0,4}$/.test(e.handle), e.handle);
const f = await mk(ID(6), 'y@test.dev', { name: 'Maximilian Alexander Bartholomew' });
check('H7 long names are cut so the handle stays within 20 characters', f.handle.length <= 20 && /^[a-z0-9]+$/.test(f.handle), f.handle);
check('H8 every handle made here passes the app’s handle rules (letters, numbers, 3 to 20 characters)', [a, b, c, d, e, f].every((x) => /^[a-z0-9]{3,20}$/.test(x.handle) && /[a-z]/.test(x.handle)));
await done();
