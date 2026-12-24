import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LEGAL, OPERATOR_NAME, SUPPORT_EMAIL, legalLaunchBlockers } from '../../src/lib/legal.ts';

// The legal pages may only say what the app really does. These checks tie the wording to the code and the migrations.
const text = (d: 'privacy' | 'terms') => LEGAL[d].sections.flatMap((s) => [s.heading, ...s.body]).join('\n');
const migration = (n: string) => fs.readFileSync(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8');

test('no placeholder or draft marker is ever shown to visitors', () => {
  for (const d of ['privacy', 'terms'] as const) { assert.doesNotMatch(text(d), /\[|\]|TODO|lorem|your email/i); assert.doesNotMatch(text(d), /CONFIRM:/); }
});
test('the contact and operator lines appear only when they are filled in, and the launch list says what is missing', () => {
  assert.equal(legalLaunchBlockers().length, [OPERATOR_NAME, SUPPORT_EMAIL].filter((v) => !v).length);
  assert.equal(text('privacy').includes('Questions or requests'), !!SUPPORT_EMAIL);
  assert.equal(text('terms').includes('Questions:'), !!SUPPORT_EMAIL);
  if (!OPERATOR_NAME) assert.doesNotMatch(text('privacy'), /run by [A-Z]/);
});
test('the privacy policy names every service that handles data, and says what feedback and error reports hold', () => {
  const t = text('privacy');
  for (const w of ['Supabase', 'Vercel', 'Resend', 'GitHub', 'Feedback you send', 'Error reports', 'user agent', 'local storage', 'backup']) assert.ok(t.includes(w), w);
});
test('"deleted after 30 days" matches the error-log cleanup in migration 048', () => {
  assert.match(text('privacy'), /delete these after 30 days/);
  assert.match(migration('048_client_errors.sql'), /interval '30 days'/);
});
test('reports you sent are deleted with your account, as migration 021 does (they were previously described as kept)', () => {
  assert.match(text('privacy'), /report you sent is deleted with your account/);
  assert.match(migration('021_safety_push_nudges.sql'), /reporter_id uuid not null references public\.profiles \(id\) on delete cascade/);
  assert.doesNotMatch(text('privacy'), /Reports are kept/);
});
test('the policy does not promise anything the app does not offer: no GitHub verification, no phone-only wording as fact, no ads', () => {
  const t = text('privacy');
  assert.match(t, /not available yet/); assert.match(t, /do not show ads/); assert.doesNotMatch(t, /from your phone/);
});
test('age statement is unchanged pending legal review', () => {
  assert.deepEqual(LEGAL.privacy.sections.find((s) => s.heading === 'Age')?.body, ['Assembly is for people aged 13 and over.']);
});
