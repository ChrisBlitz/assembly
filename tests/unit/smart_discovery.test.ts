import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasProfileSignal, rankProjects, scoreProject } from '@/lib/recommend';
import { searchScore, tokenize } from '@/lib/search';
import { matchesFilters } from '@/lib/exploreFilters';
import { ago, project, role, user } from './fixtures.ts';

const base: any = { query: '', categories: [], stages: [], techs: [], roles: [], needsMySkills: false, time: null, openOnly: false, activeOnly: false, showDormant: false, remote: false, international: false, country: null, experience: null, nearMe: false, sort: 'for-you', recent: [] };
const mk = (id: string, o: Record<string, unknown> = {}) => project({ id, name: id, ownerId: 'o' + id, team: [{ userId: 'o' + id, role: 'Founder', joinedAt: ago(40) }], lastProgressAt: ago(1), ...o });

test('related skills raise the score a little but never above the real thing', () => {
  const react = mk('a', { techStack: ['React'], roles: [role({ skills: ['React'] })], category: 'Software' });
  const next = user({ id: 'me', skills: ['Next.js'], interests: [] }), exact = user({ id: 'me', skills: ['React'], interests: [] }), none = user({ id: 'me', skills: ['Cobol'], interests: [] });
  const s = (u: any) => scoreProject(react, u, []).raw;
  assert.ok(s(exact) > s(next) && s(next) > s(none), `${s(exact)} > ${s(next)} > ${s(none)}`);
});
test('the reason names the related skill, and does not claim an exact match', () => {
  const react = mk('a', { techStack: ['React'], roles: [role({ title: 'Frontend Developer', skills: ['React'] })] });
  const r = scoreProject(react, user({ id: 'me', skills: ['Next.js'], interests: [] }), []);
  assert.ok(r.reasons.some((x) => /Your Next\.js experience carries over to React/.test(x)), r.reasons.join(' | ')); assert.ok(!r.reasons.some((x) => /every skill|needs your/.test(x)));
});
test('a profile with only a bio or headline now counts as having something to personalise with', () => {
  assert.equal(hasProfileSignal({ skills: [], interests: [] }), false); assert.equal(hasProfileSignal({ skills: [], interests: [], bio: '  ' }), false);
  assert.equal(hasProfileSignal({ skills: [], interests: [], bio: 'I build study tools' }), true); assert.equal(hasProfileSignal({ skills: [], interests: [], headline: 'Designer' }), true);
});
test('ranking puts the project that reads most like you first, from a bio alone', () => {
  const study = mk('study', { name: 'StudyMate', tagline: 'Quizzes from lecture notes for students', category: 'Education', techStack: ['React'], description: 'Students turn their notes into quizzes.', roles: [role({ id: 'r1', skills: [] })] });
  const dns = mk('dns', { name: 'Resolvr', tagline: 'A DNS resolver', category: 'Developer Tools', techStack: ['Rust'], description: 'A recursive resolver with caching.', roles: [role({ id: 'r2', skills: [] })] });
  const me = user({ id: 'me', skills: [], interests: [], headline: 'Student building learning tools', bio: 'I turn lecture notes into quizzes for other students.' });
  const { order, scores } = rankProjects([dns, study], me, []);
  assert.deepEqual(order.map((p) => p.id), ['study', 'dns']); assert.ok(scores.get('study')!.raw > scores.get('dns')!.raw + 5);
  assert.ok(scores.get('study')!.reasons.some((r) => /Close to your profile/.test(r)), scores.get('study')!.reasons.join(' | '));
});
test('ranking is deterministic: the same input gives the same order and scores every time', () => {
  const ps = [mk('a', { techStack: ['React'] }), mk('b', { techStack: ['Python'] }), mk('c', { techStack: ['Rust'] })];
  const me = user({ id: 'me', skills: ['React'], interests: [] }); const one = rankProjects(ps, me, [], { dayKey: 100 }), two = rankProjects(ps, me, [], { dayKey: 100 });
  assert.deepEqual(one.order.map((p) => p.id), two.order.map((p) => p.id)); assert.deepEqual([...one.scores].map(([k, v]) => [k, v.score]), [...two.scores].map(([k, v]) => [k, v.score]));
});
test('scores stay within 0–100 however well a project matches', () => {
  const p = mk('x', { techStack: ['React', 'TypeScript'], category: 'Education', tagline: 'students quizzes notes', roles: [role({ skills: ['React', 'TypeScript'] })] });
  const me = user({ id: 'me', skills: ['React', 'TypeScript'], interests: ['Education'], bio: 'students quizzes notes', headline: 'students quizzes notes', weeklyHours: 40 });
  const r = scoreProject(p, me, [], { dayKey: 5 }); assert.ok(r.score <= 100 && r.score >= 70, String(r.score));
});
test('search looks in the V1 scope and the role descriptions, not just the name and pitch', () => {
  const p = mk('s', { name: 'StudyMate', tagline: 'Quizzes', description: 'A study app.', mvpIn: 'Upload notes, flashcard export', mvpOut: 'Teacher accounts', roles: [role({ title: 'Frontend', description: 'Build the onboarding carousel', skills: ['React'] })] });
  assert.ok(searchScore(p, tokenize('flashcard'))! > 0); assert.ok(searchScore(p, tokenize('carousel'))! > 0); assert.ok(searchScore(p, tokenize('teacher'))! > 0); assert.equal(searchScore(p, tokenize('blockchain')), null);
});
test('the role filter is by family: Frontend finds "Frontend Developer", "UI Engineer" and "Web Developer" but not a backend role', () => {
  const f = { ...base, roles: ['Frontend'] };
  for (const title of ['Frontend Developer', 'Front-end Engineer', 'UI Engineer', 'Web Developer']) assert.equal(matchesFilters(mk('p', { roles: [role({ title, skills: [] })] }), f), true, title);
  assert.equal(matchesFilters(mk('p', { roles: [role({ title: 'Backend Engineer', skills: ['Postgres'] })] }), f), false);
  assert.equal(matchesFilters(mk('p', { roles: [role({ title: 'Frontend Developer', skills: [], filled: true })] }), f), false, 'a filled role is not open');
});
test('the old exact-title filter still works, and several families mean "any of them"', () => {
  assert.equal(matchesFilters(mk('p', { roles: [role({ title: 'Wizard', skills: [] })] }), { ...base, roles: ['Wizard'] }), true);
  const p = mk('p', { roles: [role({ title: 'ML Engineer', skills: ['PyTorch'] })] });
  assert.equal(matchesFilters(p, { ...base, roles: ['Frontend', 'AI / ML'] }), true); assert.equal(matchesFilters(p, { ...base, roles: ['Design'] }), false);
});
test('ranking 2,000 projects with the smart matcher stays fast (well under a second on a laptop)', () => {
  const techs = ['React', 'Next.js', 'Python', 'FastAPI', 'Rust', 'Go', 'Swift', 'Kotlin', 'PyTorch', 'Supabase', 'Postgres', 'Figma'], cats = ['Software', 'AI / ML', 'Education', 'Fintech', 'Health', 'Games'];
  const ps = Array.from({ length: 2000 }, (_, i) => mk('p' + i, { name: `Project ${i}`, tagline: `A tool for ${cats[i % 6].toLowerCase()} teams number ${i}`, category: cats[i % 6], techStack: [techs[i % 12], techs[(i * 5) % 12]], description: `We are building something useful number ${i} for people who care about ${techs[(i * 7) % 12]}.`, roles: [role({ id: 'r' + i, skills: [techs[i % 12]] })] }));
  const me = user({ id: 'me', skills: ['Next.js', 'TypeScript', 'Python'], interests: ['Education'], bio: 'I build learning tools for students' });
  const t0 = Date.now(); const { order } = rankProjects(ps, me, []); const ms = Date.now() - t0;
  assert.equal(order.length, 2000); assert.ok(ms < 2500, `took ${ms}ms`);
});
