import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KINDS_EMAILED, emailFor, renderEmail } from '../../supabase/functions/_shared/emailText.ts';

test('every kind the database queues has an email, and an unknown kind has none', () => {
  for (const k of KINDS_EMAILED) assert.ok(emailFor({ kind: k, projectName: 'Alpha', actorName: 'Sam' }), k);
  assert.equal(emailFor({ kind: 'direct_message', projectName: null, actorName: 'Sam' }), null);
  assert.equal(emailFor({ kind: 'mention', projectName: null, actorName: null }), null);
});
test('the email names the project and person and links to the site, with no message text field at all', () => {
  const m = renderEmail({ kind: 'application_received', projectName: 'Alpha', actorName: 'Sam' })!;
  assert.match(m.subject, /Sam applied to Alpha/); assert.match(m.text, /https:\/\/www\.assemblyapp\.dev\/requests/); assert.match(m.text, /turn it off/);
});
test('names are cleaned: no tags, no line breaks, capped', () => {
  const m = renderEmail({ kind: 'team_invite', projectName: '<script>x</script>\nProj', actorName: 'A'.repeat(200) })!;
  assert.doesNotMatch(m.subject, /[<>\n]/); assert.ok(m.subject.length < 140);
  assert.doesNotMatch(m.html, /<script>/);
});
test('missing names fall back to plain words', () => {
  assert.match(renderEmail({ kind: 'task_assigned', projectName: null, actorName: null })!.subject, /your project/);
});
