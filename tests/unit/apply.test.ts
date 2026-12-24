import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerLabel, hoursToAnswer } from '@/lib/pipeline';
import { figmaHandle, figmaLink, proofOfWork } from '@/lib/proofOfWork';

const NOW = Date.parse('2026-11-08T12:00:00Z');
const app = (hoursOld: number, o: Record<string, unknown> = {}): any => ({ status: 'pending', stage: 'applied', createdAt: new Date(NOW - hoursOld * 3_600_000).toISOString(), ...o });
const c = (o: Record<string, unknown>): any => ({ id: Math.random().toString(), userId: 'u', projectName: 'p', roleTitle: 'r', joinedAt: 't', updatesCount: 0, tasksDone: 0, shipped: false, ...o });

test('an open application has 48 hours: the label counts down and never goes negative', () => {
  assert.equal(hoursToAnswer(app(0), NOW), 48); assert.equal(Math.round(hoursToAnswer(app(30), NOW)!), 18); assert.equal(hoursToAnswer(app(60), NOW), 0);
  assert.equal(answerLabel(app(1), NOW), 'Expires in 47h'); assert.equal(answerLabel(app(47.5), NOW), 'Expires in under 1h'); assert.equal(answerLabel(app(49), NOW), 'Expiring now');
});
test('decided applications have no clock, and an intro chat still ahead pauses it', () => {
  for (const status of ['accepted', 'declined', 'expired']) assert.equal(answerLabel(app(10, { status }), NOW), null, status);
  const future = new Date(NOW + 3_600_000).toISOString(), past = new Date(NOW - 3_600_000).toISOString();
  assert.equal(answerLabel(app(70, { stage: 'interviewing', interviewAt: future }), NOW), null);
  assert.equal(answerLabel(app(70, { stage: 'interviewing', interviewAt: past }), NOW), 'Expiring now');
  assert.equal(answerLabel(app(10, { stage: 'reviewing' }), NOW), 'Expires in 38h');
});
test('proof of work: shipped projects are sprints completed; the rate counts finished versus walked away; running projects are ignored', () => {
  assert.deepEqual(proofOfWork('u', []), { sprints: 0, rate: null, started: 0 });
  const p = proofOfWork('u', [c({ shipped: true }), c({ shipped: true }), c({ leftAt: '2026-03-01' }), c({}), c({ userId: 'someone else', shipped: true })]);
  assert.deepEqual(p, { sprints: 2, rate: 67, started: 4 });
  assert.equal(proofOfWork('u', [c({ shipped: true })]).rate, 100); assert.equal(proofOfWork('u', [c({ leftAt: 'x' })]).rate, 0); assert.equal(proofOfWork('u', [c({})]).rate, null);
});
test('figma handles and links become safe figma.com links or nothing', () => {
  assert.equal(figmaLink('@alex'), 'https://www.figma.com/@alex'); assert.equal(figmaLink('alex'), 'https://www.figma.com/@alex'); assert.equal(figmaLink('figma.com/@alex'), 'https://figma.com/@alex');
  assert.equal(figmaLink('https://www.figma.com/file/abc'), 'https://www.figma.com/file/abc'); assert.equal(figmaLink('https://evil.example/figma.com'), null); assert.equal(figmaLink(''), null); assert.equal(figmaLink(undefined), null);
  assert.equal(figmaLink('@a b<script>'), 'https://www.figma.com/@abscript');   // anything that isn't a name character is dropped
  assert.equal(figmaHandle('figma.com/@alex'), '@alex'); assert.equal(figmaHandle('alex'), '@alex'); assert.equal(figmaHandle('@alex'), '@alex'); assert.equal(figmaHandle(''), null);
});
