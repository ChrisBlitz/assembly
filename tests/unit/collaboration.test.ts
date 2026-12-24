import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamFit, areasOf } from '@/lib/compatibility';
import { buildRoadmap } from '@/lib/roadmap';
import { activityLabel, lastProgress, momentum } from '@/lib/momentum';
import { creditFor } from '@/lib/trust';
import { introSlots, pipelineKey, pipelineLabel } from '@/lib/pipeline';
import { bestRole, pickStarters } from '@/lib/starterPicks';
import { TEMPLATES } from '@/lib/templates';
import { CATEGORIES } from '@/lib/categories';
import { profileStrength } from '@/lib/profileStrength';
import { ago, application, iso, project, role, user } from './fixtures.ts';

// ───────── Team fit ─────────
const owner = user({ id: 'owner', skills: ['Node.js', 'SQL'], interests: ['Software'], timezone: 'America/Chicago', communication: 'Discord' });
test('team fit: strong frontend/backend pairing is recognised and written without a score', () => {
  const fe = user({ id: 'fe', skills: ['React', 'TypeScript'], interests: ['Software'], communication: 'Discord' });
  const f = teamFit(fe, project({ experience: 'Intermediate' }), { team: [owner], role: role({ skills: ['React'] }), self: true });
  assert.match(f.headline, /good fit/i);
  assert.ok(f.points.some((p) => /frontend and backend/i.test(p.text)));
  assert.ok(f.points.length <= 5);
  assert.ok(f.points.every((p) => !/%|\/10|score|rank/i.test(p.text)), 'never looks scientifically precise');
});
test('team fit: wording changes between viewing yourself and viewing an applicant', () => {
  const fe = user({ id: 'fe', skills: ['React'] });
  const mine = teamFit(fe, project(), { team: [owner], role: role(), self: true }).points.map((p) => p.text).join(' ');
  const theirs = teamFit(fe, project(), { team: [owner], role: role(), self: false }).points.map((p) => p.text).join(' ');
  assert.match(mine, /\bYou\b/); assert.match(theirs, /\bThey\b/); assert.doesNotMatch(theirs, /\bYou\b|\byour\b/);
});
test('team fit: a real concern is never hidden behind many positives', () => {
  const p = user({ id: 'm', skills: ['React', 'TypeScript', 'Arduino'], interests: ['Software', 'Embedded'], weeklyHours: 2, communication: 'Discord' });
  const f = teamFit(p, project({ experience: 'Intermediate' }), { team: [owner], role: role({ hoursPerWeek: 12 }), self: true });
  assert.ok(f.points.some((x) => x.tone === 'note'));
});
test('team fit: sparse profile degrades gracefully', () => {
  const f = teamFit(user({ id: 'x', skills: [], interests: [], timezone: undefined, weeklyHours: 0 }), project({ roles: [], techStack: [] }), { team: [], self: true });
  assert.equal(f.points.length, 0); assert.match(f.headline, /Not much to compare/);
});
test('skill areas group related skills', () => { const a = areasOf(['React', 'Figma']); assert.ok(a.has('frontend') && a.has('design') && !a.has('backend')); });

// ───────── Roadmap ─────────
const M = (id: string, o: Record<string, unknown> = {}) => ({ id, title: 'M' + id, done: false, target: '', ...o });
test('roadmap: statuses, order, dependencies, overdue and progress', () => {
  const r = buildRoadmap({ tagline: 'Ship a rover', milestones: [M('1', { done: true, phase: 'Foundation' }), M('2', { phase: 'Foundation', targetOn: iso(-3) }), M('3', { phase: 'Build', dependsOn: '2' }), M('4', { phase: 'Build' }), M('5', { phase: 'Launch', dependsOn: '4', target: 'Dec 2026' })] } as any, { '2': { total: 4, done: 1 }, '3': { total: 2, done: 0 } });
  const st = Object.fromEntries(r.phases.flatMap((p) => p.items).map((i) => [i.milestone.id, i.status]));
  assert.deepEqual(st, { '1': 'done', '2': 'active', '3': 'waiting', '4': 'next', '5': 'waiting' });
  assert.deepEqual(r.phases.map((p) => p.name), ['Foundation', 'Build', 'Launch']);
  assert.equal(r.phases[0].items[1].overdue, true); assert.equal(r.phases[2].items[0].dateLabel, 'Dec 2026');
  assert.equal(r.nextUp?.milestone.id, '2'); assert.ok(r.overallPct > 0.2 && r.overallPct < 0.5);
});
test('roadmap: finished = 100%; all tasks done but not marked done never shows 100%; no phases = flat', () => {
  assert.equal(buildRoadmap({ tagline: 'x', milestones: [M('a', { done: true })] } as any).overallPct, 1);
  assert.ok(buildRoadmap({ tagline: 'x', milestones: [M('a')] } as any, { a: { total: 10, done: 10 } }).overallPct <= 0.9);
  assert.equal(buildRoadmap({ tagline: 'x', milestones: [M('a'), M('b')] } as any).phases.length, 1);
});

// ───────── Honest activity ─────────
test('progress: edits and application replies never make a stalled project look active', () => {
  const stalled = project({ lastActivityAt: ago(0), lastProgressAt: ago(40), updates: [{ createdAt: ago(40) }] });
  assert.equal(momentum(stalled).level, 'quiet'); assert.doesNotMatch(activityLabel(stalled).text, /Active/);
  assert.equal(momentum(project({ lastProgressAt: ago(0.1) })).level, 'hot');
  assert.equal(activityLabel(project({ createdAt: ago(3), lastProgressAt: null, updates: [] })).text, 'Just started');
  assert.equal(activityLabel(project({ createdAt: ago(90), lastProgressAt: null, lastActivityAt: ago(0), updates: [] })).text, 'No updates yet');
  assert.equal(momentum(project({ lifecycle: 'dormant', lastProgressAt: ago(1) })).level, 'quiet');
  assert.equal(lastProgress(project({ lastProgressAt: undefined, lastActivityAt: ago(2) })) !== null, true, 'falls back before migration 018');
});

// ───────── Contribution credit ─────────
const contrib = (o: Record<string, unknown> = {}): any => ({ id: 'c1', userId: 'u', joinedAt: ago(30), updatesCount: 0, tasksDone: 0, checkinsCount: 0, ...o });
const conf = (n: number, ownerId?: string): any[] => Array.from({ length: n }, (_, i) => ({ contributionId: 'c1', confirmerId: i === 0 && ownerId ? ownerId : 'x' + i }));
test('credit: being on the team is not credit', () => {
  assert.equal(creditFor(contrib(), [], 'own').counts, false);
  assert.equal(creditFor(contrib(), conf(2), 'own').counts, false, 'confirmations without recorded work do not count');
});
test('credit: recorded work over time, or confirmation, or founding, counts', () => {
  assert.equal(creditFor(contrib({ updatesCount: 2, tasksDone: 1 }), [], 'own').level, 'evidenced');
  assert.equal(creditFor(contrib({ updatesCount: 3, joinedAt: ago(2) }), [], 'own').counts, false, 'too recent');
  assert.equal(creditFor(contrib({ tasksDone: 1 }), conf(1, 'own'), 'own').level, 'confirmed');
  assert.equal(creditFor(contrib({ updatesCount: 1 }), conf(2), 'own').level, 'confirmed');
  assert.equal(creditFor(contrib({ updatesCount: 1 }), conf(1), 'own').counts, false);
  assert.equal(creditFor(contrib({ userId: 'own' }), [], 'own').level, 'founder');
  assert.equal(creditFor(contrib({ checkinsCount: 3 }), [], 'own').level, 'evidenced', 'weekly check-ins are recorded work');
  assert.equal(creditFor(contrib({ checkinsCount: 1 }), conf(1, 'own'), 'own').level, 'confirmed', 'and a lone check-in can be confirmed');
});

// ───────── Pipeline helpers ─────────
test('pipeline: open applications show their stage, decided ones their outcome', () => {
  assert.equal(pipelineKey(application({ status: 'pending', stage: 'reviewing' })), 'reviewing');
  assert.equal(pipelineKey(application({ status: 'accepted', stage: 'interviewing' })), 'accepted');
  assert.equal(pipelineLabel('interviewing'), 'Interviewing');
});
test('intro slots are all in the future and distinct', () => {
  const slots = introSlots(); const now = Date.now();
  assert.ok(slots.length >= 6 && slots.every((s) => s.at.getTime() > now));
  assert.equal(new Set(slots.map((s) => s.at.getTime())).size, slots.length);
});

// ───────── Templates & starter picks ─────────
test('every template is valid for the Create form and the database limits', () => {
  assert.equal(TEMPLATES.length, 4); assert.ok(TEMPLATES.every((t) => !('tasks' in t) && !('milestones' in t)), 'the checklist comes from the sprint, not the template');
  for (const t of TEMPLATES) {
    assert.ok(CATEGORIES.includes(t.category), t.id + ' category');
    assert.ok(t.description.length >= 20, t.id + ' description');
    assert.equal(new Set(t.roles.map((r) => r.title)).size, t.roles.length, t.id + ' duplicate roles');
    assert.ok(t.roles.length >= 1 && t.roles.length <= 8);
    assert.ok(t.roles.every((r) => r.title.length >= 3 && r.title.length <= 40 && r.skills.length <= 8 && r.hours >= 1 && r.hours <= 40));
    assert.ok(t.techStack.length >= 1 && t.weeklyHours >= 1);
  }
  assert.ok(TEMPLATES.some((t) => t.difficulty === 'Beginner'), 'at least one beginner-friendly template');
});
test('starter picks: only open, active, recruiting projects with a role you can apply for; varied; no padding with mismatches', () => {
  const me = user({ id: 'me', skills: ['Python', 'React'], interests: ['AI / ML', 'Software'], experience: 'Beginner', weeklyHours: 5 });
  const mk = (id: string, o: Record<string, unknown>) => project({ id, ownerId: 'o' + id, team: [{ userId: 'o' + id, role: 'Founder', joinedAt: ago(40) }], updates: [{ id: 'u' + id, authorId: 'o' + id, createdAt: ago(2), kind: 'progress', body: '' }], ...o });
  const ps = [
    mk('a', { category: 'AI / ML', experience: 'Beginner', roles: [role({ id: 'a1', skills: ['Python'], hoursPerWeek: 5 })] }),
    mk('b', { category: 'Software', experience: 'Beginner', roles: [role({ id: 'b1', skills: ['React'] })] }),
    mk('c', { category: 'AI / ML', roles: [role({ id: 'c1', skills: ['Python'] })] }),
    mk('adv', { category: 'Aerospace', experience: 'Advanced', roles: [role({ id: 'd1', skills: ['C++'], hoursPerWeek: 15 })] }),
    mk('full', { roles: [role({ id: 'f1', filled: true, skills: ['React'] })] }),
    mk('dorm', { lifecycle: 'dormant' }), mk('closed', { recruiting: false }), mk('mine', { ownerId: 'me' }),
  ];
  const picks = pickStarters(ps, me, []);
  const ids = picks.map((x) => x.project.id);
  assert.ok(picks.length <= 3 && picks.length >= 2);
  for (const bad of ['adv', 'full', 'dorm', 'closed', 'mine']) assert.ok(!ids.includes(bad), `${bad} must not be picked`);
  assert.ok(picks.every((x) => !x.role.filled && x.why.length >= 1));
  assert.notEqual(picks[0].project.category + picks[1].project.category, 'AI / MLAI / ML', 'prefers variety in the first picks');
  assert.ok(!pickStarters(ps, me, [application({ applicantId: 'me', roleId: 'a1', projectId: 'a', status: 'pending' })]).some((x) => x.project.id === 'a'), 'already-applied projects are not offered');
  assert.equal(bestRole(ps[0], me, [])!.id, 'a1');
});

// ───────── Profile strength ─────────
test('profile strength: empty is low, complete is high, points add up to 100', () => {
  const empty = profileStrength(user({ skills: [], interests: [], bio: '', headline: '', onboarded: false, weeklyHours: 5 }));
  const full = profileStrength(user({ skills: ['a', 'b', 'c'], interests: ['x'], bio: 'x'.repeat(50), headline: 'Dev', github: 'github.com/a', avatarUrl: 'u', pastProjects: [{ id: '1' }] }));
  assert.ok(empty.score <= 10 && full.score === 100);
  assert.equal(full.items.reduce((n, i) => n + i.points, 0), 100);
  assert.equal(empty.ready, false); assert.equal(full.ready, true);
});
