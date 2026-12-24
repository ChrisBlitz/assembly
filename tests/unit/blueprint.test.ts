import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blueprintErrors, daysUntil, endLabel, httpsLink, LIMITS, shiftDay, sprintCap, sprintEnd, sprintStatus, wordCount } from '@/lib/blueprint';

const ok = { title: 'StudyMate', pitch: 'Turns lecture notes into quizzes', problem: 'Students lose hours rewriting notes. We turn them into quizzes.', mvpIn: 'Upload notes, get a quiz', mvpOut: 'Mobile app' };
const NOON = new Date('2026-11-08T12:00:00');

test('words are counted the way people count them', () => {
  assert.equal(wordCount(''), 0); assert.equal(wordCount('   '), 0); assert.equal(wordCount('one'), 1); assert.equal(wordCount('  a  b\nc\td '), 4);
});
test('a complete blueprint has no errors', () => assert.deepEqual(blueprintErrors(ok), {}));
test('every missing piece is named in plain words', () => {
  const e = blueprintErrors({ title: '', pitch: '', problem: '', mvpIn: '', mvpOut: '' });
  assert.deepEqual(Object.keys(e).sort(), ['mvpIn', 'mvpOut', 'pitch', 'problem', 'title']);
  assert.match(e.mvpOut, /out of scope/);
});
test('limits match the database: 60, 140, 300 words, 600 characters', () => {
  assert.deepEqual(blueprintErrors({ ...ok, title: 'x'.repeat(60) }), {}); assert.ok(blueprintErrors({ ...ok, title: 'x'.repeat(61) }).title);
  assert.deepEqual(blueprintErrors({ ...ok, pitch: 'x'.repeat(140) }), {}); assert.ok(blueprintErrors({ ...ok, pitch: 'x'.repeat(141) }).pitch);
  const w = (n: number) => Array.from({ length: n }, (_, i) => 'w' + i).join(' ');
  assert.deepEqual(blueprintErrors({ ...ok, problem: w(300) }), {}); assert.match(blueprintErrors({ ...ok, problem: w(301) }).problem, /301 words.*300/);
  assert.ok(blueprintErrors({ ...ok, mvpIn: 'x'.repeat(601) }).mvpIn); assert.equal(LIMITS.roles, 4);
});
test('a sprint is at least a week and never more than 30 days', () => {
  assert.equal(sprintEnd(30, NOON), '2026-12-08'); assert.equal(sprintEnd(99, NOON), '2026-12-08'); assert.equal(sprintEnd(1, NOON), '2026-11-15'); assert.equal(sprintEnd(14, NOON), '2026-11-22');
});
test('days left and the words for them', () => {
  assert.equal(daysUntil('2026-11-18', NOON), 10); assert.equal(daysUntil('2026-11-08', NOON), 0); assert.equal(daysUntil('2026-11-05', NOON), -3);
  assert.equal(sprintStatus('2026-11-18', NOON), '10 days left'); assert.equal(sprintStatus('2026-11-09', NOON), '1 day left'); assert.equal(sprintStatus('2026-11-08', NOON), 'Ends today');
  assert.equal(sprintStatus('2026-11-07', NOON), 'Ended 1 day ago'); assert.equal(sprintStatus('2026-11-05', NOON), 'Ended 3 days ago');
  assert.match(endLabel('2026-12-08'), /Dec/);
});
test('moving the end date stays inside the window: never before today, never past 30 days after posting', () => {
  const cap = sprintCap('2026-11-01T10:00:00'); assert.equal(cap, '2026-12-01');
  assert.equal(shiftDay('2026-11-30', 1, '2026-11-08', cap), '2026-12-01'); assert.equal(shiftDay('2026-12-01', 1, '2026-11-08', cap), '2026-12-01');
  assert.equal(shiftDay('2026-11-09', -1, '2026-11-08', cap), '2026-11-08'); assert.equal(shiftDay('2026-11-08', -1, '2026-11-08', cap), '2026-11-08');
});
test('links are upgraded to https or refused', () => {
  assert.equal(httpsLink('figma.com/file/abc'), 'https://figma.com/file/abc'); assert.equal(httpsLink('http://discord.gg/xyz'), 'https://discord.gg/xyz'); assert.equal(httpsLink('https://github.com/a/b'), 'https://github.com/a/b');
  for (const bad of ['', '  ', 'not a link', 'javascript:alert(1)', 'https://', 'a b.com', 'https://' + 'x'.repeat(300) + '.com']) assert.equal(httpsLink(bad), null, bad);
});
