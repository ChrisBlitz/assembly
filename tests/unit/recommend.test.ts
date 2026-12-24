import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasProfileSignal, matchLabel, rankProjects, scoreProject } from '@/lib/recommend';
import { ago, application, project, role, user } from './fixtures.ts';

const me = user({ id: 'me', skills: ['React', 'TypeScript'], interests: ['Software'], weeklyHours: 8, experience: 'Intermediate' });
const web = project({ id: 'w', category: 'Software', techStack: ['React', 'TypeScript'], roles: [role({ skills: ['React', 'TypeScript'], hoursPerWeek: 6 })] });
const hw = project({ id: 'h', category: 'Embedded', techStack: ['C++'], roles: [role({ id: 'rh', skills: ['C++'], hoursPerWeek: 6 })] });

test('your own and joined projects are never recommended', () => {
  assert.equal(scoreProject(project({ ownerId: 'me' }), me, []).score, -1);
  assert.equal(scoreProject(project({ team: [{ userId: 'me', role: 'Dev', joinedAt: ago(3) }] }), me, []).score, -1);
});
test('scores stay within 0–100 and explain themselves', () => {
  const r = scoreProject(web, me, []);
  assert.ok(r.score > 0 && r.score <= 100);
  assert.ok(r.reasons.length >= 1 && r.reasons.length <= 2);
  assert.ok(r.reasons.every((x) => typeof x === 'string' && x.length > 5));
});
test('matching skills + interests beats a mismatch', () => assert.ok(scoreProject(web, me, []).raw > scoreProject(hw, me, []).raw + 20));
test('"every skill" is called out only when all role skills match', () => {
  assert.match(scoreProject(web, me, []).reasons.join(' '), /every skill/i);
  const partial = project({ roles: [role({ skills: ['React', 'Rust'] })], techStack: ['React'] });
  assert.doesNotMatch(scoreProject(partial, me, []).reasons.join(' '), /every skill/i);
});
test('a dormant project keeps its honest match %, but is always ordered after projects you can join', () => {
  const d = { ...web, id: 'd', lifecycle: 'dormant' as const };
  assert.equal(scoreProject(d, me, []).score, scoreProject(web, me, []).score);
  assert.deepEqual(rankProjects([d, hw, web], me, []).order.map((p) => p.id), ['w', 'h', 'd']);   // even a weaker joinable match comes first
});
test('full projects (no open roles) are demoted', () => assert.ok(scoreProject({ ...web, roles: [role({ filled: true, skills: ['React'] })] }, me, []).raw < scoreProject(web, me, []).raw * 0.6));
test('a project you applied to everywhere is demoted', () => assert.ok(scoreProject(web, me, [application({ applicantId: 'me', roleId: 'r1', projectId: 'w' })]).raw < scoreProject(web, me, []).raw));
test('low hours reduce the availability points', () => assert.ok(scoreProject(web, { ...me, weeklyHours: 1 }, []).raw < scoreProject(web, me, []).raw));
test('beginner-friendly projects rank higher for beginners', () => {
  const beginner = user({ id: 'b', skills: ['React'], experience: 'Beginner' });
  const easy = project({ id: 'e', experience: 'Beginner' }), hard = project({ id: 'x', experience: 'Advanced' });
  assert.ok(scoreProject(easy, beginner, []).raw > scoreProject(hard, beginner, []).raw);
  // The card shows the single best fit reason: a skill match outranks "beginner friendly" (which also appears as a tag).
  const noSkills = user({ id: 'b2', skills: ['Rust'], experience: 'Beginner' });
  assert.match(scoreProject(easy, noSkills, []).reasons.join(' '), /Beginner friendly/);
});
test('consistent weekly updates beat one quiet burst', () => {
  const weekly = project({ updates: [0, 7, 14, 21].map((d) => ({ id: 'u' + d, authorId: 'owner', createdAt: ago(d), kind: 'progress', body: '' })) });
  const burst = project({ updates: [{ id: 'u', authorId: 'owner', createdAt: ago(1), kind: 'progress', body: '' }] });
  assert.ok(scoreProject(weekly, me, []).raw > scoreProject(burst, me, []).raw);
});
test('already-seen projects drop a little; saved similar projects lift', () => {
  const base = scoreProject(web, me, []).raw;
  assert.ok(scoreProject(web, me, [], { seen: new Set(['w']) }).raw < base);
  const like = project({ id: 'liked', category: 'Software', techStack: ['React', 'TypeScript'] });
  assert.ok(scoreProject(web, me, [], { liked: [{ project: like, how: 'saved' }] }).raw > base);
});
test('the match % never changes with the day, what you opened, what you saved, or how new or busy a project is', () => {
  const base = scoreProject(web, me, []).score;
  const like = project({ id: 'liked', category: 'Software', techStack: ['React', 'TypeScript'] });
  const weekly = { ...web, updates: [0, 7, 14, 21].map((d) => ({ id: 'u' + d, authorId: 'owner', createdAt: ago(d), kind: 'progress', body: '' })), createdAt: ago(1) };
  for (const r of [scoreProject(web, me, [], { dayKey: 1 }), scoreProject(web, me, [], { dayKey: 2 }), scoreProject(web, me, [], { seen: new Set(['w']) }), scoreProject(web, me, [], { liked: [{ project: like, how: 'saved' }] }), scoreProject(weekly as any, me, [])])
    assert.equal(r.score, base);
});
test('the feed is ordered strictly by match: a lower % is never above a higher one', () => {
  const ps = Array.from({ length: 40 }, (_, i) => project({ id: 'p' + i, category: i % 3 ? 'Software' : 'Games', techStack: i % 2 ? ['React'] : ['Rust', 'Go'], roles: [role({ id: 'r' + i, skills: i % 4 ? ['React', 'TypeScript'] : ['Python'], hoursPerWeek: 4 + (i % 9) })], experience: (['Beginner', 'Intermediate', 'Advanced', 'Any'] as const)[i % 4], createdAt: ago(i), updates: i % 5 ? [] : [{ id: 'u' + i, authorId: 'owner', createdAt: ago(1), kind: 'progress', body: '' }] }));
  const { order, scores } = rankProjects(ps, me, [], { dayKey: 7, seen: new Set(['p3', 'p8']) });
  const pct = order.map((p) => scores.get(p.id)!.score);
  for (let i = 1; i < pct.length; i++) assert.ok(pct[i - 1] >= pct[i], `position ${i}: ${pct[i - 1]} then ${pct[i]}`);
});
test('projects with the same % are ordered by activity and your history, and only exact ties rotate by day', () => {
  const a = project({ id: 'a', category: 'Software', techStack: ['React', 'TypeScript'], roles: [role({ id: 'ra', skills: ['React', 'TypeScript'], hoursPerWeek: 6 })], updates: [0, 7, 14].map((d) => ({ id: 'ua' + d, authorId: 'owner', createdAt: ago(d), kind: 'progress', body: '' })) });
  const b = { ...a, id: 'b', name: 'Other', roles: [role({ id: 'rb', skills: ['React', 'TypeScript'], hoursPerWeek: 6 })], updates: [] };
  const r = rankProjects([b, a], me, []); assert.equal(r.scores.get('a')!.score, r.scores.get('b')!.score); assert.equal(r.order[0].id, 'a', 'the team that ships weekly comes first');
});
test('rankProjects orders best first and exposes a score for every project', () => {
  const { order, scores } = rankProjects([hw, web], me, []);
  assert.equal(order[0].id, 'w');
  assert.ok(scores.has('w') && scores.has('h'));
});
test('matchLabel thresholds and profile-signal helper', () => {
  assert.equal(matchLabel(75), 'Great match'); assert.equal(matchLabel(55), 'Good match'); assert.equal(matchLabel(20), null);
  assert.equal(hasProfileSignal(user()), false); assert.equal(hasProfileSignal(user({ skills: ['Go'] })), true); assert.equal(hasProfileSignal(user({ interests: ['Games'] })), true);
});
test('a user with an empty profile still gets a ranking without errors', () => {
  const empty = user({ id: 'e', skills: [], interests: [] });
  assert.doesNotThrow(() => rankProjects([web, hw], empty, []));
});

test('signals you have not filled in are left out instead of counting as zero', () => {
  const noInterests = { ...me, interests: [] };
  const otherInterest = { ...me, interests: ['Games'] };
  assert.ok(scoreProject(web, noInterests, []).score > scoreProject(web, otherInterest, []).score, 'no interests is not the same as the wrong interest');
  assert.ok(scoreProject(web, noInterests, []).score >= 70, String(scoreProject(web, noInterests, []).score));
});
test('a project that lists no tech stack is not marked down for it', () => {
  const noStack = { ...web, id: 'ns', techStack: [] };
  assert.ok(Math.abs(scoreProject(noStack, me, []).score - scoreProject(web, me, []).score) <= 8, `${scoreProject(noStack, me, []).score} vs ${scoreProject(web, me, []).score}`);
});
test('hours are compared with the role you would actually fill, not the smallest role on the project', () => {
  const twoRoles = project({ id: 't', category: 'Software', techStack: ['React'], roles: [role({ id: 'ra', title: 'Frontend', skills: ['React', 'TypeScript'], hoursPerWeek: 20 }), role({ id: 'rb', title: 'Writer', skills: ['Copywriting'], hoursPerWeek: 2 })] });
  const lowHours = { ...me, weeklyHours: 8 }, enough = { ...me, weeklyHours: 20 };
  assert.ok(scoreProject(twoRoles, enough, []).score > scoreProject(twoRoles, lowHours, []).score, 'the Frontend role needs 20h; 8h should count against the match');
});
test('a perfect fit scores high and a poor fit scores low, so the number means something', () => {
  const perfect = scoreProject(web, me, []).score, poor = scoreProject(hw, me, []).score;
  assert.ok(perfect >= 80, `perfect ${perfect}`); assert.ok(poor <= 30, `poor ${poor}`);
});
test('an abandoned project (no progress for 30 days) keeps its honest % but is listed after projects people are still building', () => {
  const stale = { ...web, id: 'stale', createdAt: ago(90), lastProgressAt: ago(45), updates: [] };
  const { order, scores } = rankProjects([stale, hw], me, []);
  assert.equal(scores.get('stale')!.score, scoreProject(web, me, []).score); assert.deepEqual(order.map((p) => p.id), ['h', 'stale']);
});
