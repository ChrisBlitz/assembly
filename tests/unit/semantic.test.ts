import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, canonical, semanticMatch, skillCoverage, skillSimilarity, tokens } from '@/lib/semantic';
import { roleFamily } from '@/lib/roles';
import { project, role, user } from './fixtures.ts';

const study = project({ id: 'study', name: 'StudyMate', tagline: 'Turns lecture notes into adaptive quizzes for students', category: 'Education', techStack: ['React', 'TypeScript', 'Supabase'],
  description: 'Students waste hours rewriting notes into flashcards. We generate quizzes from notes and track what you know.', roles: [role({ id: 'r1', title: 'Frontend Developer', skills: ['React', 'TypeScript'] })] });
const dns = project({ id: 'dns', name: 'Resolvr', tagline: 'A fast DNS resolver written in Rust', category: 'Developer Tools', techStack: ['Rust', 'C'], description: 'A recursive DNS resolver with caching and DNSSEC validation for servers.', roles: [role({ id: 'r2', title: 'Systems Engineer', skills: ['Rust'] })] });
const fin = project({ id: 'fin', name: 'Pocketbudget', tagline: 'A calm budgeting app', category: 'Fintech', techStack: ['React Native', 'TypeScript'], description: 'Manual entry envelopes and weekly review, no bank linking.', roles: [role({ id: 'r3', title: 'Mobile Developer', skills: ['React Native'] })] });

test('different names for the same skill are the same skill', () => {
  for (const [a, b] of [['Next.js', 'nextjs'], ['Postgres', 'PostgreSQL'], ['Node', 'node.js'], ['ML', 'Machine Learning'], ['TS', 'TypeScript'], ['UI/UX', 'UX']]) assert.equal(skillSimilarity(a, b), 1, `${a} / ${b}`);
  assert.equal(canonical('  K8s '), 'kubernetes');
});
test('related skills count a little (0.6), unrelated ones not at all, and it is symmetrical', () => {
  assert.equal(skillSimilarity('Next.js', 'React'), 0.6); assert.equal(skillSimilarity('React', 'Next.js'), 0.6); assert.equal(skillSimilarity('FastAPI', 'Python'), 0.6);
  assert.equal(skillSimilarity('PyTorch', 'TensorFlow'), 0.6); assert.equal(skillSimilarity('Figma', 'Rust'), 0); assert.equal(skillSimilarity('', 'React'), 0); assert.equal(skillSimilarity('Swift', 'Kotlin'), 0.6);
});
test('coverage: exact skills count fully, related ones partly, and it says which is which', () => {
  const c = skillCoverage(['Next.js', 'TypeScript'], ['React', 'TypeScript']);
  assert.deepEqual(c.exact, ['TypeScript']); assert.deepEqual(c.related, [{ have: 'Next.js', need: 'React' }]); assert.equal(c.ratio, 0.8);
  assert.equal(skillCoverage(['React'], ['React']).ratio, 1); assert.equal(skillCoverage([], ['React']).ratio, 0); assert.equal(skillCoverage(['React'], []).ratio, 0);
  assert.equal(skillCoverage(['Figma'], ['Rust']).ratio, 0);
});
test('words: common filler is dropped, plurals fold together, tech names survive', () => {
  assert.deepEqual(tokens('We are building apps for the students!'), ['student']); assert.deepEqual(tokens('Students and student'), ['student', 'student']); assert.deepEqual(tokens('Kubernetes, AWS and CSS'), ['kubernetes', 'aws', 'css']);
  assert.ok(tokens('Next.js and C++ and C#').includes('next.js')); assert.ok(tokens('C++').includes('c++')); assert.deepEqual(tokens(''), []);
});
test('a profile that reads like a project ranks it above one that does not, and says which words carried it', () => {
  const idx = buildIndex([study, dns, fin]);
  const me = user({ id: 'me', skills: ['Next.js', 'TypeScript'], interests: ['Education'], headline: 'Frontend developer who builds study tools', bio: 'I like building tools that help students learn from their notes.' });
  const a = semanticMatch(study, me, idx), b = semanticMatch(dns, me, idx), c = semanticMatch(fin, me, idx);
  assert.ok(a.score > c.score && c.score > b.score, `study ${a.score} > budget ${c.score} > dns ${b.score}`);
  assert.ok(a.score > 0.4, 'a genuinely close project scores well'); assert.ok(b.score < 0.1, 'an unrelated one scores near zero');
  assert.ok(a.terms.length > 0 && a.terms.length <= 3); assert.ok(a.terms.some((t) => ['student', 'note', 'typescript', 'education', 'study'].includes(t)), a.terms.join(','));
});
test('past projects count: someone who built a Rust DNS tool matches the resolver', () => {
  const idx = buildIndex([study, dns, fin]);
  const me = user({ id: 'me', skills: [], interests: [], pastProjects: [{ id: 'p', name: 'DNS cache', role: 'Dev', year: '2025', summary: 'A caching DNS resolver in Rust', tech: ['Rust'] }] });
  assert.ok(semanticMatch(dns, me, idx).score > semanticMatch(study, me, idx).score + 0.2);
});
test('an empty profile matches nothing, and the result is always between 0 and 1 and the same every time', () => {
  const idx = buildIndex([study, dns, fin]); const empty = user({ id: 'e', skills: [], interests: [], headline: '', bio: '' });
  assert.equal(semanticMatch(study, empty, idx).score, 0);
  const me = user({ id: 'm', skills: ['React', 'TypeScript', 'Supabase', 'Education'], interests: ['Education'], bio: 'students quizzes notes flashcards' });
  for (const p of [study, dns, fin]) { const s = semanticMatch(p, me, idx).score; assert.ok(s >= 0 && s <= 1); assert.equal(semanticMatch(p, me, idx).score, s); }
});
test('a project that was added after the index was built still scores (no crash)', () => {
  const idx = buildIndex([dns]); const me = user({ id: 'm', skills: ['React'], interests: [] });
  assert.ok(Number.isFinite(semanticMatch(study, me, idx).score));
});
test('role families group the different ways people name the same job', () => {
  for (const t of ['Frontend Developer', 'Front-end Engineer', 'UI Engineer (React)', 'Web Developer']) assert.equal(roleFamily(t), 'Frontend', t);
  for (const t of ['Backend Engineer', 'Back-end Developer', 'API Engineer']) assert.equal(roleFamily(t), 'Backend', t);
  assert.equal(roleFamily('Full-stack Developer'), 'Full-stack'); assert.equal(roleFamily('Fullstack Engineer'), 'Full-stack');
  assert.equal(roleFamily('ML Engineer'), 'AI / ML'); assert.equal(roleFamily('AI Researcher'), 'AI / ML'); assert.equal(roleFamily('Lead UI/UX Designer'), 'Design'); assert.equal(roleFamily('Product Designer'), 'Design');
  assert.equal(roleFamily('iOS Developer'), 'Mobile'); assert.equal(roleFamily('React Native Developer'), 'Mobile'); assert.equal(roleFamily('DevOps Engineer'), 'DevOps'); assert.equal(roleFamily('QA Tester'), 'QA'); assert.equal(roleFamily('Product Manager'), 'Product');
});
test('when the title says nothing, the skills decide; and unknown roles are "Other"', () => {
  assert.equal(roleFamily('Engineer', ['PyTorch']), 'AI / ML'); assert.equal(roleFamily('Builder', ['Figma']), 'Design'); assert.equal(roleFamily('Engineer', ['Postgres']), 'Backend'); assert.equal(roleFamily('Wizard', []), 'Other');
  assert.equal(roleFamily('Engineer', ['React']), 'Frontend');
});
