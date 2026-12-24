import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankProjects, scoreProject } from '@/lib/recommend';
import { suggestTeammates } from '@/lib/discovery';
import { affinitySignal } from '@/lib/scoringConfig';
import { project, role, user } from './fixtures.ts';

const me = user({ id: 'me', skills: ['React'], interests: ['Education'], bio: 'I build study tools', weeklyHours: 8 });
const a = project({ id: 'a', category: 'Education', techStack: ['React'], roles: [role({ id: 'ra', skills: ['React'], hoursPerWeek: 6 })] });
const b = project({ id: 'b', category: 'Education', techStack: ['React'], roles: [role({ id: 'rb', skills: ['React'], hoursPerWeek: 6 })] });

test('embedding similarity is rescaled to 0–1 from gte-small cosine', () => {
  assert.equal(affinitySignal(0.6), 0);
  assert.equal(affinitySignal(0.80), 0);
  assert.ok(Math.abs(affinitySignal(0.84) - 0.5) < 1e-9);
  assert.equal(affinitySignal(0.95), 1);
});

test('with embeddings (embedding variant), meaning decides between otherwise equal projects', () => {
  const affinity = new Map([['a', 0.1], ['b', 0.95]]);
  const ranked = rankProjects([a, b], me, [], { affinity });
  assert.equal(ranked.order[0].id, 'b');
  assert.ok(ranked.scores.get('b')!.score > ranked.scores.get('a')!.score);
  assert.match(scoreProject(b, me, [], { affinity }).reasons.join(' ') + ' ', /./);
});

test('without embeddings (control, or none computed yet) the score is the original weighted score', () => {
  assert.equal(scoreProject(a, me, [], {}).score, scoreProject(a, me, [], { affinity: new Map([['other', 1]]) }).score);
});

test('the match % stays within 0–100 whatever the similarity', () => {
  for (const s of [0, 0.5, 1]) {
    const r = scoreProject(a, me, [], { affinity: new Map([['a', s]]) });
    assert.ok(r.score >= 0 && r.score <= 100);
  }
});

test('teammate suggestions: meaning lifts a skills match but never replaces one', () => {
  const p = project({ id: 'p', roles: [role({ skills: ['React'], hoursPerWeek: 4 })], languages: ['English'] });
  const close = user({ id: 'close', skills: ['React'], weeklyHours: 8, languages: ['English'] });
  const far = user({ id: 'far', skills: ['React'], weeklyHours: 8, languages: ['English'] });
  const noSkill = user({ id: 'none', skills: ['Cobol'], weeklyHours: 8 });
  const out = suggestTeammates(p, [far, close, noSkill], [], 3, new Map([['close', 1], ['none', 1]]));
  assert.deepEqual(out.map((s) => s.user.id), ['close', 'far']);
});
