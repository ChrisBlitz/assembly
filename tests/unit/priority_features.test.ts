import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builderProgress } from '../../src/lib/builderProgress.ts';
import { projectHealthIntel } from '../../src/lib/healthIntel.ts';
import { compatibility, pairReasons, recommendBuilders, teamCoverage } from '../../src/lib/teamCompat.ts';
import { ago, application, iso, project, role, user } from './fixtures.ts';

const owner = user({ id: 'owner', name: 'Dana Whitfield', skills: ['React', 'TypeScript'], timezone: 'America/New_York', headline: 'Frontend developer' });
const P = (o: any = {}) => project({ techStack: ['React', 'Postgres'], roles: [role({ id: 'r1', title: 'Backend Engineer', skills: ['Postgres', 'Node'], hoursPerWeek: 6 }), role({ id: 'r2', title: 'Product Designer', skills: ['Figma'], hoursPerWeek: 4 })], ...o });

// ───────── team compatibility ─────────
test('coverage: what the team has, what it lacks, and which kinds of person are missing', () => {
  const c = teamCoverage(P(), [owner]);
  assert.deepEqual(c.covered, ['React']);
  assert.deepEqual([...c.missing].sort(), ['Figma', 'Node', 'Postgres']);
  assert.ok(c.gaps.includes('Design') && c.gaps.includes('Backend'));
});
test('a skill the team already has is not counted as missing, and filled roles don’t create gaps', () => {
  const c = teamCoverage(P({ roles: [role({ title: 'Frontend Developer', skills: ['React'], filled: true })] }), [owner]);
  assert.deepEqual(c.missing, ['Postgres']); assert.deepEqual(c.gaps, []);
});
test('compatibility rewards the skills the team lacks, explains why, and is deterministic', () => {
  const dev = user({ id: 'b', name: 'Bo Chen', skills: ['Postgres', 'Node'], weeklyHours: 8, interests: ['Embedded'], timezone: 'America/Chicago' });
  const a = compatibility(dev, P(), [owner]); const b = compatibility(dev, P(), [owner]);
  assert.deepEqual(a, b);
  assert.deepEqual([...a.complements].sort(), ['Node', 'Postgres']);
  assert.equal(a.role?.title, 'Backend Engineer');
  assert.ok(a.reasons.some((r) => /doesn’t have yet/.test(r)) && a.reasons.some((r) => /covers the 6 h/.test(r)));
  assert.ok(a.score > 70 && a.score <= 100);
});
test('someone with nothing the team needs scores low, and a time-zone clash on a non-remote project gets a caution', () => {
  const far = user({ id: 'c', skills: ['Swift'], weeklyHours: 2, timezone: 'Asia/Tokyo' });
  assert.ok(compatibility(far, P(), [owner]).score < 25);
  const clash = compatibility(user({ id: 'd', skills: ['Postgres'], timezone: 'Asia/Tokyo' }), P({ isRemote: false }), [owner]);
  assert.match(clash.caution ?? '', /async/);
});
test('recommendations exclude the team and people who already applied, best fit first', () => {
  const good = user({ id: 'g', name: 'Gia', skills: ['Postgres', 'Node', 'Figma'], weeklyHours: 8 });
  const ok = user({ id: 'o', name: 'Omar', skills: ['Figma'], weeklyHours: 6 });
  const applied = user({ id: 'a', name: 'Ann', skills: ['Postgres'] });
  const r = recommendBuilders(P(), [owner, good, ok, applied], [owner], new Set(['a']));
  assert.deepEqual(r.map((x) => x.user.id), ['g', 'o']);
});
test('pair reasons name what each brings and when they can talk', () => {
  const r = pairReasons(owner, user({ id: 'x', name: 'Xi Wu', skills: ['Postgres'], timezone: 'Europe/Berlin' }));
  assert.ok(r.some((s) => /Xi adds Postgres/.test(s)) && r.some((s) => /Dana adds React, TypeScript/.test(s)));
});

// ───────── project health ─────────
const NOW = Date.now();
const task = (o: any = {}) => ({ id: `t${Math.random()}`, projectId: 'p1', title: 't', description: '', status: 'todo', createdAt: ago(10), priority: 'normal', blocked: false, blockedReason: '', ...o });
const member = (o: any = {}) => ({ userId: 'u', roleTitle: 'Eng', isOwner: false, joinedAt: ago(20), missedStreak: 0, checkedInNow: true, health: 'active', ...o });

test('health is counted from real records: progress, blockers, overdue, missed milestones, reviews', () => {
  const h = projectHealthIntel({
    project: project({ milestones: [{ id: 'm1', title: 'A', done: true }, { id: 'm2', title: 'B', done: false, targetOn: iso(-3) }] }),
    tasks: [task({ status: 'done' }), task({ status: 'done' }), task({ status: 'review' }), task({ blocked: true, dueOn: iso(-2) })],
    pulse: [member({ pendingCount: 2 }), member({ userId: 'v' })], reviews: [], now: NOW,
  });
  assert.equal(h.progressPct, 50); assert.deepEqual(h.milestones, { done: 1, total: 2 }); assert.equal(h.tasks.inReview, 1);
  assert.equal(h.openBlockers, 1); assert.equal(h.overdueTasks, 1); assert.equal(h.missedMilestones.length, 1); assert.equal(h.unreviewed, 2);
  assert.deepEqual(h.risks.map((r) => r.key).sort(), ['blockers', 'milestones', 'overdue', 'reviews']);
  assert.ok(h.risks.every((r) => r.fix.length > 10));
});
test('a healthy project is On track with no risks, and with no tasks the milestones carry progress', () => {
  const h = projectHealthIntel({ project: project({ milestones: [{ id: 'm', title: 'A', done: true }] }), tasks: [], pulse: [member()], reviews: [], now: NOW });
  assert.equal(h.level, 'on_track'); assert.equal(h.progressPct, 100); assert.deepEqual(h.risks, []);
});
test('status follows fixed rules: someone gone quiet plus overdue work needs attention', () => {
  const h = projectHealthIntel({ project: project(), tasks: [task({ dueOn: iso(-5) }), task({ dueOn: iso(-4) }), task({ dueOn: iso(-3) })], pulse: [member({ userId: 'q', health: 'flagged' })], reviews: [], now: NOW });
  assert.equal(h.level, 'needs_attention'); assert.deepEqual(h.participation.quiet, ['q']);
});
test('the sprint trend counts tasks finished inside each sprint', () => {
  const rv = { id: 'r', number: 1, startedAt: ago(30), endedAt: ago(16), review: '' };
  const h = projectHealthIntel({ project: project({ sprintStartedAt: ago(14), sprintNumber: 2, sprintEndsOn: iso(10) }), tasks: [task({ status: 'done', completedAt: ago(20) }), task({ status: 'done', completedAt: ago(18) }), task({ status: 'done', completedAt: ago(3) })], pulse: [], reviews: [rv], now: NOW });
  assert.deepEqual(h.sprintTrend, [{ sprint: 1, done: 2 }, { sprint: 2, done: 1 }]);
});
test('a sprint about to end well short of done is flagged', () => {
  const h = projectHealthIntel({ project: project({ sprintStartedAt: ago(27), sprintNumber: 1, sprintEndsOn: iso(2) }), tasks: [task({ status: 'done' }), task(), task(), task()], pulse: [], reviews: [], now: NOW });
  assert.ok(h.risks.some((r) => r.key === 'sprint'));
});

// ───────── my progress ─────────
test('progress is summarised from real records, with the next things to do', () => {
  const me = 'u1';
  const mine = project({ id: 'p1', team: [{ userId: 'owner', role: 'Founder', joinedAt: ago(40) }, { userId: me, role: 'Backend Engineer', joinedAt: ago(10) }], techStack: ['Postgres'], roles: [role({ title: 'Backend Engineer', skills: ['Node'], filled: true })], updates: [{ id: 'u', authorId: me, title: '', body: 'x', createdAt: ago(2), isAnnouncement: false }] });
  const done = project({ id: 'p2', name: 'Old', shippedAt: ago(30), team: [{ userId: me, role: 'Dev', joinedAt: ago(90) }], techStack: ['Postgres'] });
  const t = [task({ id: 'a', projectId: 'p1', assigneeId: me, status: 'doing', dueOn: iso(-1), title: 'Late' }), task({ id: 'b', projectId: 'p1', assigneeId: me, status: 'done', completedAt: ago(2), title: 'Shipped it' }), task({ id: 'c', projectId: 'p1', assigneeId: 'other' })];
  const p = builderProgress({ meId: me, mySkills: ['Postgres'], projects: [mine, done], applications: [application({ applicantId: me, status: 'pending' })], tasks: t as any, contributions: [], pendingReviews: 2, checkinDue: [mine], now: NOW });
  assert.equal(p.current.length, 1); assert.equal(p.shipped.length, 1);
  assert.deepEqual(p.responsibilities.map((x) => x.id), ['a']); assert.equal(p.weekly.tasksDone, 1); assert.equal(p.weekly.updatesPosted, 1);
  assert.equal(p.applications.pending.length, 1);
  assert.ok(p.skills.find((s) => s.skill === 'Postgres')?.projects === 2);
  assert.ok(p.accomplishments.some((a) => a.title === 'Shipped Old') && p.accomplishments.some((a) => /Shipped it/.test(a.title)));
  assert.deepEqual(p.nextActions.map((a) => a.key).slice(0, 3), ['checkin:p1', 'reviews', 'overdue']);
});
test('someone with no team is pointed at Discover', () => {
  const p = builderProgress({ meId: 'u1', mySkills: [], projects: [project()], applications: [], tasks: [], contributions: [], pendingReviews: 0, checkinDue: [], now: NOW });
  assert.deepEqual(p.nextActions.map((a) => a.key), ['find']);
});
