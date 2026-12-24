import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describe as describeNotification } from '@/lib/notifications';
import { REPORT_REASONS } from '@/lib/safety';
import { project, role, user, application } from './fixtures.ts';

const ctx = { users: [user({ id: 'a', name: 'Ada Lovelace' })], projects: [project({ id: 'p1', name: 'Rover', roles: [role({ id: 'r1', title: 'Firmware' })] })], applications: [application({ id: 'app1', projectId: 'p1', roleId: 'r1' })] } as any;
const n = (type: string, o: Record<string, unknown> = {}): any => ({ id: 'n', type, actorId: 'a', projectId: 'p1', applicationId: 'app1', createdAt: new Date().toISOString(), ...o });

test('every notification type has human wording and, where it makes sense, a place to go', () => {
  const types = ['application_received', 'application_accepted', 'application_declined', 'project_update', 'project_dormant', 'application_expired', 'member_left', 'member_removed', 'vouch_received', 'ownership_claim', 'ownership_transferred', 'new_project', 'milestone_done', 'task_assigned', 'direct_message', 'member_joined', 'application_waiting', 'first_update_reminder'];
  for (const t of types) { const d = describeNotification(n(t, { detail: 'detail text' }), ctx); assert.ok(d.title && d.title.length > 5, t); assert.doesNotMatch(d.title, /undefined|null/, t); }
});
test('the new nudge and teammate notifications read well and link to the right screen', () => {
  const joined = describeNotification(n('member_joined'), ctx); assert.equal(joined.title, 'Ada Lovelace joined Rover'); assert.equal(joined.href, '/workspace/p1');
  const waiting = describeNotification(n('application_waiting'), ctx); assert.match(waiting.title, /application to Rover is waiting/); assert.equal(waiting.href, '/applicant/app1');
  const first = describeNotification(n('first_update_reminder'), ctx); assert.match(first.title, /first update on Rover/); assert.equal(first.href, '/project/p1');
});
test('sprint and Pulse Check notifications explain what to do and open the workspace', () => {
  const at = (t: string, o: Record<string, unknown> = {}) => describeNotification(n(t, o), ctx);
  assert.match(at('sprint_started').title, /Rover sprint has started/); assert.equal(at('sprint_started').href, '/workspace/p1');
  assert.match(at('pulse_due').title, /Weekly check-in is open on Rover/); assert.match(at('pulse_due').body!, /Sunday at 12:00 UTC/); assert.equal(at('pulse_due').href, '/workspace/p1');
  assert.match(at('pulse_missed').body!, /Two in a row.*re-open your role/); assert.match(at('pulse_flagged').title, /Ada Lovelace has gone quiet on Rover/); assert.match(at('pulse_flagged').body!, /re-open their role/);
  const q = at('contribution_disputed', { detail: 'Which commit?' }); assert.match(q.title, /asked about your work/); assert.match(q.body, /Which commit\?/);
  assert.match(at('contribution_acknowledged').body, /counts toward your badge/); assert.match(at('contribution_resolved', { detail: 'upheld' }).body, /reviewed it/);
  assert.equal(at('sprint_ended', { detail: '2:ended' }).title, 'Sprint 2 of Rover has ended'); assert.match(at('sprint_ended', { detail: '2:reminder' }).title, /ended 2 days ago/); assert.match(at('sprint_ended', { detail: '2:ended' }).body, /start Sprint 3, or ship/);
  assert.match(at('mention', { detail: '@sam can you check?' }).title, /mentioned you/); assert.equal(at('mention').href, '/workspace/p1?tab=discussion');
  assert.match(at('task_comment', { detail: 'Build the API' }).title, /commented on “Build the API”/); assert.equal(at('update_reply').href, '/project/p1?tab=updates');
  const back = at('member_reinstated'); assert.match(back.title, /back on/); assert.match(back.body, /reinstated you/);
  const blocked = at('pulse_blocked', { detail: 'Waiting on the API keys' }); assert.match(blocked.title, /Ada Lovelace is blocked/); assert.equal(blocked.body, 'Waiting on the API keys');
  assert.equal(at('application_accepted').href, '/workspace/p1');
  assert.match(at('application_expired').body!, /48 hours/);
});
test('an intro chat notification names the time and opens the applications list', () => {
  const d = describeNotification(n('intro_scheduled', { applicationId: 'app1', detail: new Date(Date.now() + 86_400_000).toISOString() }), ctx);
  assert.match(d.title, /would like an intro chat/); assert.match(d.body!, /About Rover/); assert.equal(d.href, '/requests');
});
test('a direct message opens the conversation with its sender; task notifications open the workspace', () => {
  assert.equal(describeNotification(n('direct_message', { detail: 'hi' }), ctx).href, '/chat/a');
  assert.equal(describeNotification(n('task_assigned'), ctx).href, '/workspace/p1');
});
test('notifications about things that no longer exist still render', () => {
  const d = describeNotification(n('application_received', { actorId: 'gone', projectId: 'deleted', applicationId: undefined }), ctx);
  assert.match(d.title, /Someone applied to a project/); assert.equal(d.href, undefined);
});
test('report reasons are unique and cover the database\'s allowed set', () => {
  const keys = REPORT_REASONS.map((r) => r.key); assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual([...keys].sort(), ['harassment', 'impersonation', 'inappropriate', 'other', 'scam', 'spam']);
});
