import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AFFINITY_CEIL, AFFINITY_FLOOR, SCORING_VERSION, SCORING_WEIGHTS, affinitySignal, scoringId } from '@/lib/scoringConfig';
import { scoreProject } from '@/lib/recommend';
import { project, role, user } from './fixtures.ts';

// The label is a promise about the numbers. Changing a weight or threshold means bumping SCORING_VERSION AND adding the new row here,
// so a result recorded as "w1" always means exactly this configuration.
const KNOWN: Record<string, string> = {
  w1: JSON.stringify({ weights: { roleSkills: 34, semantic: 22, interests: 18, tech: 12, availability: 9, levelFit: 5 }, floor: 0.8, ceil: 0.88 }),
};
test('the scoring version label matches the numbers it stands for', () => {
  assert.ok(KNOWN[SCORING_VERSION], `SCORING_VERSION "${SCORING_VERSION}" needs a row in this test`);
  assert.equal(JSON.stringify({ weights: SCORING_WEIGHTS, floor: AFFINITY_FLOOR, ceil: AFFINITY_CEIL }), KNOWN[SCORING_VERSION], 'weights or thresholds changed without bumping SCORING_VERSION');
});

test('the recorded id is stable, and has the shape the database accepts (migration 049)', () => {
  assert.equal(scoringId(), scoringId());
  assert.match(scoringId(), /^[A-Za-z0-9._:-]{1,40}$/);
  assert.match(scoringId(), new RegExp(`^${SCORING_VERSION}:[0-9a-f]{8}$`));
});

test('the weights add up to 100, so the match % is out of a known total', () => {
  assert.equal(Object.values(SCORING_WEIGHTS).reduce((a, b) => a + b, 0), 100);
});

test('the thresholds are ordered and the rescaling is monotone and bounded', () => {
  assert.ok(AFFINITY_FLOOR < AFFINITY_CEIL);
  let prev = -1; for (let s = 0.5; s <= 1; s += 0.01) { const v = affinitySignal(s); assert.ok(v >= prev && v >= 0 && v <= 1); prev = v; }
});

test('the scoring really uses the configured weights: a perfect profile can reach, and never pass, 100', () => {
  const me = user({ id: 'me', skills: ['React'], interests: ['Education'], weeklyHours: 20, experience: 'Intermediate', bio: 'react education' });
  const p = project({ id: 'p', category: 'Education', experience: 'Intermediate', techStack: ['React'], roles: [role({ skills: ['React'], hoursPerWeek: 5 })] });
  const r = scoreProject(p, me, [], { affinity: new Map([['p', 1]]) });
  assert.equal(r.score, 100);
});

test('the pieces that record the version agree: the app sends scoringId(), and the migration accepts that shape', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/049_scoring_version_and_account_kind.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes("'^[A-Za-z0-9._:-]{1,40}$'"));
  assert.ok(readFileSync(new URL('../../src/lib/discoveryLog.ts', import.meta.url), 'utf8').includes('scoringId()'));
});
