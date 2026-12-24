// Does the embedding-enhanced ranking recommend the RIGHT projects? REAL gte-small embeddings (tests/fixtures/gte_small.json,
// made by tests/fixtures/gen_gte_fixture.mjs with the same model weights the `embed` Edge Function uses) of a small controlled
// corpus with known relevant and unrelated pairs, run through the real scoring code. The vectors are real; the data and the
// profiles are invented for the test, and the corpus is small, so this checks direction and safety, not final calibration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rankProjects, scoreProject } from '@/lib/recommend';
import { suggestTeammates } from '@/lib/discovery';
import { affinitySignal } from '@/lib/scoringConfig';
import { project, role, user } from './fixtures.ts';

type Item = { id: string; text: string; vector: number[] };
const fx = JSON.parse(readFileSync(new URL('../fixtures/gte_small.json', import.meta.url), 'utf8')) as { model: string; dims: number; projects: Item[]; profiles: Item[] };
const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
const signal = affinitySignal; // the shipped rescaling (src/lib/scoringConfig.ts)

const WANT: Record<string, string> = { 'edu-dev': 'studymate', teacher: 'studymate', ml: 'plantdoc', ios: 'cafe', backend: 'ledger' };
const sim = (u: string, p: string) => cos(fx.profiles.find((x) => x.id === u)!.vector, fx.projects.find((x) => x.id === p)!.vector);

// The same people and projects, as the app would hold them.
const people: Record<string, any> = {
  'edu-dev': user({ id: 'edu-dev', skills: ['React', 'TypeScript'], interests: ['Education'], headline: 'Frontend developer who loves education technology', weeklyHours: 8 }),
  teacher: user({ id: 'teacher', skills: ['Figma', 'JavaScript'], interests: ['Education'], headline: 'Former high-school teacher turned app builder', bio: 'I make tools that help pupils revise for exams and retain what they studied.', weeklyHours: 8 }),
  ml: user({ id: 'ml', skills: ['PyTorch', 'Python'], interests: ['Climate'], weeklyHours: 8 }),
  ios: user({ id: 'ios', skills: ['Swift', 'SwiftUI'], interests: ['Social'], weeklyHours: 8 }),
  backend: user({ id: 'backend', skills: ['Node.js', 'PostgreSQL'], interests: ['Fintech'], weeklyHours: 8 }),
};
const mk = (id: string, name: string, category: string, stack: string[], roles: [string, string[]][], tagline: string, description: string) => project({
  id, name, category, tagline, description, techStack: stack, ownerId: `owner-${id}`, team: [{ userId: `owner-${id}`, role: 'Founder', joinedAt: new Date().toISOString() }],
  roles: roles.map(([title, skills], i) => role({ id: `${id}-r${i}`, title, skills, hoursPerWeek: 6 })),
});
const projects = [
  mk('studymate', 'StudyMate', 'Education', ['React', 'TypeScript', 'Supabase'], [['Frontend Developer', ['React', 'TypeScript']]], 'Quizzes from your lecture notes', 'Students drown in notes. We turn lecture notes into flashcards and quizzes.'),
  mk('plantdoc', 'Plant Doctor', 'Climate', ['Python', 'PyTorch'], [['ML Engineer', ['PyTorch', 'Computer Vision']]], 'Diagnose crop disease from a photo', 'A computer vision model for leaf photos.'),
  mk('cafe', 'Café Finder', 'Social', ['Swift', 'SwiftUI'], [['iOS Engineer', ['Swift', 'SwiftUI']]], 'Quiet cafés to work from', 'A map of cafés with fast wifi.'),
  mk('ledger', 'Ledger', 'Fintech', ['Node.js', 'PostgreSQL'], [['Backend Developer', ['Node.js', 'PostgreSQL']]], 'Budgeting for students', 'Track spending and split bills.'),
  mk('lingo', 'LinguaLoop', 'Education', ['React Native'], [], 'Learn a language by chatting', 'Conversation practice for language learners.'), // closest to the learning profiles, but no open seat
];
const affinityFor = (u: string) => new Map(projects.map((p) => [p.id, signal(sim(u, p.id))]));

test('E-real 1: the vectors are what the model contract says (384 dimensions, unit length, gte-small)', () => {
  assert.equal(fx.model, 'gte-small'); assert.equal(fx.dims, 384);
  for (const v of [...fx.projects, ...fx.profiles]) { assert.equal(v.vector.length, 384); assert.ok(Math.abs(Math.hypot(...v.vector) - 1) < 1e-3, `${v.id} is unit length`); }
});

test('E-real 2: each profile\'s closest project by meaning is the one that is actually about their work', () => {
  for (const [u, want] of Object.entries(WANT)) {
    const ranked = fx.projects.map((p) => [p.id, sim(u, p.id)] as const).sort((a, b) => b[1] - a[1]);
    assert.equal(ranked[0][0], want, `${u} → ${ranked.map(([id, s]) => `${id} ${s.toFixed(3)}`).join(', ')}`);
    assert.ok(ranked[0][1] - ranked[1][1] >= 0.015, `${u}: the right project leads the runner-up by a clear margin (${(ranked[0][1] - ranked[1][1]).toFixed(3)})`);
  }
});

test('E-real 3: even with no words in common (a teacher\'s bio vs a flashcard app), meaning finds the project', () => {
  const t = new Set(fx.profiles.find((p) => p.id === 'teacher')!.text.toLowerCase().match(/[a-z]{4,}/g));
  const overlap = (fx.projects.find((p) => p.id === 'studymate')!.text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => t.has(w) && !['skills', 'built', 'with', 'roles', 'interested', 'that', 'help', 'from'].includes(w));
  assert.ok(overlap.length <= 3, `almost no shared vocabulary (${overlap.join(', ')})`);
  assert.equal(rankProjects(projects, people.teacher, [], { affinity: affinityFor('teacher') }).order[0].id, 'studymate');
});

test('E-real 4: the rescaled signal separates related from unrelated (this is what the old 0.72 floor got wrong)', () => {
  for (const [u, want] of Object.entries(WANT)) {
    assert.ok(signal(sim(u, want)) >= 0.5, `${u} with ${want}: ${signal(sim(u, want)).toFixed(2)}`);
    for (const p of fx.projects) {
      if (p.id === want || p.id === 'lingo' || (u === 'edu-dev' || u === 'teacher') && p.id === 'ledger') continue; // learning-adjacent projects may legitimately be near
      assert.ok(signal(sim(u, p.id)) <= 0.35, `${u} with ${p.id} (unrelated) must not earn much of the semantic weight: ${signal(sim(u, p.id)).toFixed(2)}`);
    }
  }
});

test('E-real 5: the explanation "Close in meaning" appears only for genuinely close projects', () => {
  for (const u of Object.keys(WANT)) {
    for (const p of projects) {
      const r = scoreProject(p, people[u], [], { affinity: affinityFor(u) });
      const claims = r.reasons.some((x) => /Close in meaning/.test(x));
      if (claims) assert.ok(signal(sim(u, p.id)) >= 0.5, `${u}/${p.id} claims closeness at similarity ${sim(u, p.id).toFixed(3)}`);
    }
  }
});

test('E-real 6: both variants return a valid ranking; the embedding variant ranks the right project first for every profile', () => {
  for (const u of Object.keys(WANT)) {
    const control = rankProjects(projects, people[u], [], {});
    const emb = rankProjects(projects, people[u], [], { affinity: affinityFor(u) });
    for (const r of [control, emb]) { assert.equal(r.order.length, projects.length); for (const p of projects) { const s = r.scores.get(p.id)!.score; assert.ok(s >= 0 && s <= 100); } }
    assert.equal(emb.order[0].id, WANT[u], `${u}: embedding variant first = ${emb.order[0].id}`);
  }
});

test('E-real 7: meaning never overrides eligibility: a project with no open seat stays below every joinable one', () => {
  for (const u of ['edu-dev', 'teacher']) {
    const boosted = new Map(affinityFor(u)); boosted.set('lingo', 1); // the best possible semantic score for the one with no seat
    const order = rankProjects(projects, people[u], [], { affinity: boosted }).order.map((p) => p.id);
    assert.equal(order.at(-1), 'lingo', `${u}: ${order.join(' > ')}`);
  }
});

test('E-real 8: meaning never overrides a clear skills fit, and never makes your own project show up', () => {
  const a = new Map(affinityFor('edu-dev')); a.set('ledger', 1); a.set('studymate', 0); // worst case for the skills match
  const order = rankProjects(projects, people['edu-dev'], [], { affinity: a }).order.map((p) => p.id);
  assert.equal(order[0], 'studymate', `React/TypeScript skills still win over a backend project at perfect similarity: ${order.join(' > ')}`);
  const mine = { ...projects[0], ownerId: 'edu-dev' };
  assert.equal(scoreProject(mine, people['edu-dev'], [], { affinity: new Map([[mine.id, 1]]) }).score, -1);
});

test('E-real 9: missing or partial embeddings fall back to the original scoring for those projects', () => {
  const partial = new Map([['studymate', signal(sim('edu-dev', 'studymate'))]]); // the sweep has only reached one project
  for (const p of projects.filter((x) => x.id !== 'studymate')) {
    assert.equal(scoreProject(p, people['edu-dev'], [], { affinity: partial }).score, scoreProject(p, people['edu-dev'], [], {}).score, `${p.id} scored exactly as control`);
  }
  const none = rankProjects(projects, people['edu-dev'], [], { affinity: new Map() });
  assert.equal(none.order.length, projects.length);
  assert.deepEqual(none.order.map((p) => p.id), rankProjects(projects, people['edu-dev'], [], {}).order.map((p) => p.id));
});

test('E-real 10: teammate matching by meaning: the owner of StudyMate is shown the education-minded builders before the others', () => {
  const owner = projects[0];
  const aff = new Map(Object.keys(people).map((u) => [u, signal(sim(u, 'studymate'))] as const));
  const pool = Object.values(people).map((p: any) => ({ ...p, skills: [...new Set([...p.skills, 'React'])] })); // everyone can do the job, so only meaning separates them
  const out = suggestTeammates(owner, pool, [], 3, aff).map((s) => s.user.id);
  assert.ok(out.slice(0, 2).includes('edu-dev') && out.slice(0, 2).includes('teacher'), out.join(', '));
});
