// P1c: the team-composition score is exactly the documented weights: fills a skill the team lacks 40, fits an open role 25,
// hours cover the role 15, working-day overlap 10, cares about this kind of project 10 (7 own interest + up to 3 from past behaviour).
// Test-only file: it asserts what src/lib/teamCompat.ts already does.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compatibility, recommendBuilders, teamCoverage } from '../../src/lib/teamCompat.ts';
import { project, role, user } from './fixtures.ts';

const owner = user({ id: 'owner', name: 'Owen Founder', skills: ['Postgres'], timezone: 'America/New_York', interests: [] });
// The team has Postgres; the open role needs React + TypeScript, which nobody on the team has.
const P = (o: Record<string, unknown> = {}) => project({ category: 'Education', techStack: [], roles: [role({ skills: ['React', 'TypeScript'], hoursPerWeek: 5 })], team: [{ userId: 'owner', role: 'Founder', joinedAt: '2026-01-01' }], ...o });
const ideal = (o: Record<string, unknown> = {}) => user({ id: 'c', name: 'Cam Candidate', skills: ['React', 'TypeScript'], weeklyHours: 10, timezone: 'America/New_York', interests: ['Education'], ...o });
const score = (u: any, p = P()) => compatibility(u, p, [owner]).score;

test('an ideal candidate scores exactly 100: 40 + 25 + 15 + 10 + 10 (interest 7 + 3 from past behaviour)', () => {
  const c = compatibility(ideal(), P(), [owner], 1);
  assert.equal(c.score, 100); assert.deepEqual(c.complements.sort(), ['React', 'TypeScript']); assert.equal(c.role?.title, 'Frontend Developer');
});

test('each weight, removed on its own, takes away exactly its share (baseline 97: everything but the past-behaviour 3)', () => {
  const base = score(ideal()); assert.equal(base, 97);
  assert.equal(score(ideal({ interests: [] })), base - 7, 'not interested in the category: the 7 own-interest points go');
  assert.equal(score(ideal({ weeklyHours: 0 })), base - 15, 'no hours at all: the 15 for hours go');
  assert.equal(score(ideal({ weeklyHours: 2.5 })), base - 7.5 + (Math.round(base - 7.5) - (base - 7.5)), 'half the hours the seat needs: half of the 15 (rounded to a whole point)');
  assert.equal(score(ideal({ timezone: 'Asia/Tokyo' })), base - 10, 'no shared working day with the team: the 10 for overlap go');
  assert.equal(score(ideal({ timezone: null })), base - 5, 'an unknown time zone counts as 5 of the 10, not 0');
  // only one of the two missing skills: skills part 40 -> 20 and role fit 25 -> 12.5
  assert.equal(score(ideal({ skills: ['React'] })), Math.round(base - 20 - 12.5));
});

test('a person with nothing the team needs scores nothing for skills or role, whatever else is true', () => {
  const c = compatibility(user({ id: 'n', skills: ['Cooking'], weeklyHours: 20, timezone: 'America/New_York', interests: ['Education'] }), P(), [owner]);
  assert.deepEqual(c.complements, []); assert.equal(c.role, undefined);
  assert.equal(c.score, 0 + 0 + 0 + 10 + 7, 'skills 0, role 0, hours 0 (they need a role); overlap 10; interest 7');
});

test('the weights add up to 100 and the score never leaves 0 to 100', () => {
  assert.equal(40 + 25 + 15 + 10 + 10, 100);
  for (const u of [ideal(), ideal({ skills: [] }), ideal({ weeklyHours: 99 }), user({ id: 'q' })]) { const s = compatibility(u, P(), [owner], 5).score; assert.ok(s >= 0 && s <= 100, String(s)); }
});

test('suggestions are the people who would fill a gap, best first; nobody already on the team or already applied; same input, same order', () => {
  const a = ideal({ id: 'a', name: 'Ann' }), b = ideal({ id: 'b', name: 'Bo', skills: ['React'] }), c = ideal({ id: 'c2', name: 'Cy', skills: ['Cooking'] }), d = ideal({ id: 'd', name: 'Di' });
  const list = recommendBuilders(P(), [a, b, c, d, owner], [owner], new Set(['d']), 5);
  assert.deepEqual(list.map((x) => x.user.id), ['a', 'b'], 'Ann (both skills) before Bo (one); Cy has nothing to offer; Di already applied; the owner is on the team');
  assert.deepEqual(recommendBuilders(P(), [a, b, c, d, owner], [owner], new Set(['d']), 5).map((x) => x.user.id), ['a', 'b']);
});

test('what the team has and what is missing come from the open roles and the stack, never from filled roles', () => {
  const p = P({ techStack: ['Postgres'], roles: [role({ skills: ['React'] }), role({ id: 'r2', skills: ['Rust'], filled: true })] });
  const cov = teamCoverage(p, [owner]);
  assert.deepEqual(cov.needed.sort(), ['Postgres', 'React']); assert.deepEqual(cov.covered, ['Postgres']); assert.deepEqual(cov.missing, ['React']);
});
