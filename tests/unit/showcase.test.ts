import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseShowcase, showcaseShareText } from '../../src/lib/showcase.ts';

const raw = { members: [
  { user_id: 'a', role: 'Founder', is_owner: true, badge: true, milestones: ['Launch'], tasks_done: 4, accomplishments: [{ summary: 'Shipped the landing page', my_part: 'All of it', url: 'https://x.dev', evidence: 'live_app', at: '2026-11-01' }] },
  { user_id: 'b', role: 'Frontend', is_owner: false, badge: false, milestones: [null], tasks_done: 0, accomplishments: [] },
] };
test('the showcase response is read safely, including empty and odd values', () => {
  const m = parseShowcase(raw); assert.equal(m.length, 2); assert.equal(m[0].accomplishments[0].myPart, 'All of it'); assert.deepEqual(m[1].milestones, []);
  assert.deepEqual(parseShowcase(null), []);
});
test('the share text has the goal, what was built, links, the team and (for one person) their verified part', () => {
  const t = showcaseShareText({ name: 'StudyMate', tagline: 'Quizzes from notes', shippedNote: 'Live for students', shippedBuilt: 'Auth and a quiz engine', techStack: ['React'], demoUrl: 'https://s.app', githubUrl: undefined, demoVideoUrl: undefined }, parseShowcase(raw), [{ id: 'a', name: 'Maya' }, { id: 'b', name: 'Leo' }], 'a');
  assert.match(t, /^StudyMate: Live for students/); assert.match(t, /What we built: Auth and a quiz engine/); assert.match(t, /My part \(Founder\): All of it · Verified Builder/);
  assert.match(t, /Team: Maya \(Founder\), Leo \(Frontend\)/); assert.match(t, /Live: https:\/\/s\.app/); assert.ok(!/Code:/.test(t));
});
