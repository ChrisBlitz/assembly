import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describe as describeNotification } from '../../src/lib/notifications.ts';
import { project, user } from './fixtures.ts';

const ctx = { users: [user({ id: 'bob', name: 'Bob Ray' })], projects: [project({ id: 'p1', name: 'Pulse Ring' })], applications: [] } as never;
const n = (detail?: string) => ({ id: 'n1', type: 'task_in_review', actorId: 'bob', projectId: 'p1', detail, createdAt: new Date().toISOString() }) as never;

test('a review notification shows the task and what the person did', () => {
  const d = describeNotification(n('Quiz screen layout\nBuilt it with a progress bar and tested on a phone.'), ctx);
  assert.match(d.title, /Bob Ray finished a task/);
  assert.match(d.body ?? '', /“Quiz screen layout” on Pulse Ring\./); assert.match(d.body ?? '', /They did: Built it with a progress bar and tested on a phone\./); assert.match(d.body ?? '', /Mark it done or send it back/);
});
test('an older notification with only the title still reads as before', () => {
  const d = describeNotification(n('Quiz screen layout'), ctx);
  assert.equal(d.body, '“Quiz screen layout” on Pulse Ring. Mark it done or send it back.');
});
test('a notification with no detail still has a body', () => { assert.equal(describeNotification(n(undefined), ctx).body, 'On Pulse Ring.'); });
