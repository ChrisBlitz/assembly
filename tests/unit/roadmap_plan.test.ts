import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activityDraft, detectKind, milestoneProgress, roadmapErrors, roadmapHealth, roadmapWeek, spreadWeeks, suggestRoadmap, taskMoves, weekActivity, weeksLabel,
} from '@/lib/roadmapPlan';

const task = (o: any = {}) => ({ id: 't', projectId: 'p', title: 'T', description: '', status: 'todo', priority: 'normal', blocked: false, blockedReason: '', createdAt: '2026-11-01', ...o });

test('the kind of software is read from the project itself', () => {
  assert.equal(detectKind({ description: 'An iOS and Android app built with Expo' }), 'mobile');
  assert.equal(detectKind({ description: 'Summarises lecture notes with an LLM' }), 'ai');
  assert.equal(detectKind({ category: 'Games', description: 'Puzzle platformer' }), 'game');
  assert.equal(detectKind({ description: 'A CLI that lints SQL', category: 'Developer Tools' }), 'api');
  assert.equal(detectKind({ description: 'A SaaS website for tutors', techStack: ['Next.js'] }), 'web');
  assert.equal(detectKind({ description: 'An analytics dashboard for clubs' }), 'data');
  assert.equal(detectKind({ description: 'Helps neighbours share tools' }), 'general');
  assert.equal(detectKind({ description: 'email marketing' }), 'general', '"ai" inside a word does not count');
});
test('suggestions fit the timeline: they start at week 1, end at the last week, and never overlap backwards', () => {
  for (const weeks of [1, 2, 4, 8, 13, 26]) {
    const { milestones } = suggestRoadmap({ description: 'A web app', weeks });
    assert.equal(milestones[0].startWeek, 1, `${weeks}`); assert.equal(milestones[milestones.length - 1].endWeek, weeks, `${weeks}`);
    for (const m of milestones) assert.ok(m.startWeek <= m.endWeek && m.endWeek <= weeks && m.tasks.length > 0 && m.details.length > 0);
    for (let i = 1; i < milestones.length; i++) assert.ok(milestones[i].startWeek >= milestones[i - 1].startWeek);
    assert.equal(roadmapErrors(milestones, weeks), null);
  }
});
test('suggestions are tailored: the AI template, the backend named in the stack, a designer, a QA tester, and a beta step for long roadmaps', () => {
  const ai = suggestRoadmap({ description: 'An AI tutor', techStack: ['Supabase'], roles: [{ title: 'Product Designer' }, { title: 'QA Tester' }], weeks: 12 });
  assert.equal(ai.kind, 'ai'); assert.equal(ai.milestones[0].title, 'Problem & Data');
  assert.ok(ai.milestones.some((m) => m.tasks.some((t) => /with Supabase/.test(t))));
  assert.ok(ai.milestones[0].tasks.includes('Create the visual design in Figma')); assert.ok(ai.milestones.some((m) => m.tasks.includes('Write the test plan')));
  assert.ok(ai.milestones.some((m) => m.title === 'Beta with real users'));
  assert.ok(!suggestRoadmap({ description: 'An AI tutor', weeks: 6 }).milestones.some((m) => m.title === 'Beta with real users'));
});
test('weeks are shared out by weight; a very short roadmap lets milestones share a week', () => {
  assert.deepEqual(spreadWeeks([1, 2, 1, 1], 10), [{ startWeek: 1, endWeek: 2 }, { startWeek: 3, endWeek: 6 }, { startWeek: 7, endWeek: 8 }, { startWeek: 9, endWeek: 10 }]);
  assert.deepEqual(spreadWeeks([1, 1, 1, 1], 1).map((s) => `${s.startWeek}-${s.endWeek}`), ['1-1', '1-1', '1-1', '1-1']);
  assert.equal(weeksLabel(3, 3), 'Week 3'); assert.equal(weeksLabel(3, 5), 'Weeks 3–5');
});
test('the founder\'s draft is checked before posting', () => {
  const ok = { key: 'a', title: 'Build', details: '', startWeek: 1, endWeek: 2, tasks: [] };
  assert.equal(roadmapErrors([], 4), 'Add at least one milestone.');
  assert.equal(roadmapErrors([{ ...ok, title: ' ' }], 4), 'Every milestone needs a title.');
  assert.match(roadmapErrors([{ ...ok, endWeek: 6 }], 4)!, /fit inside the 4-week roadmap/);
  assert.equal(roadmapErrors([ok], 4), null);
});
test('who may move a task where matches the database: assignee up to In Review, reviewers approve, founder anything', () => {
  const ctx = (meId: string, canReview = false) => ({ meId, ownerId: 'owner', canReview });
  assert.deepEqual(taskMoves(task({ status: 'doing', assigneeId: 'me' }), ctx('me')), ['todo', 'review']);
  assert.ok(!taskMoves(task({ status: 'review', assigneeId: 'me' }), ctx('me')).includes('done'));
  assert.deepEqual(taskMoves(task({ status: 'review', assigneeId: 'bob' }), ctx('me', true)), ['done', 'doing']);
  assert.deepEqual(taskMoves(task({ status: 'doing', assigneeId: 'bob' }), ctx('me', true)), []);
  assert.deepEqual(taskMoves(task({ status: 'review', assigneeId: 'bob' }), ctx('me')), []);
  assert.deepEqual(taskMoves(task({ status: 'todo', assigneeId: 'bob' }), ctx('owner')), ['doing', 'review', 'done']);
});
test('progress and health: tasks done, blockers, overdue work and late milestones', () => {
  const now = new Date('2026-11-10T12:00:00');
  const m = { id: 'm', title: 'Core', done: false, target: '', targetOn: '2026-11-20' };
  const ts = [task({ id: '1', milestoneId: 'm', status: 'done' }), task({ id: '2', milestoneId: 'm', status: 'review' }), task({ id: '3', milestoneId: 'm', blocked: true }), task({ id: '4', milestoneId: 'm', dueOn: '2026-11-01' })];
  assert.deepEqual(milestoneProgress(m as any, ts as any, now), { total: 4, done: 1, review: 1, blocked: 1, overdue: 1, pct: 0.25, late: false });
  assert.equal(roadmapHealth({ milestones: [m] } as any, ts as any, now).status, 'at_risk');
  assert.equal(roadmapHealth({ milestones: [{ ...m, targetOn: '2026-11-01' }] } as any, [], now).status, 'behind');
  assert.equal(roadmapHealth({ milestones: [{ ...m, done: true, targetOn: '2026-11-01' }] } as any, [], now).status, 'on_track');
});
test('the roadmap week counts from Sprint 1, across sprints', () => {
  assert.deepEqual(roadmapWeek({ roadmapStartedAt: '2026-10-01T12:00:00Z', sprintStartedAt: '2026-11-05T12:00:00Z', roadmapWeeks: 12 } as any, new Date('2026-11-10T12:00:00Z')), { week: 6, total: 12 });
  assert.equal(roadmapWeek({} as any), null);
});
test('the check-in is drafted from the week\'s task activity (only your own tasks, only this week)', () => {
  const since = new Date('2026-11-08T12:00:00Z').getTime();
  const ts = [task({ id: '1', title: 'Dashboard', status: 'done', assigneeId: 'me', statusChangedAt: '2026-11-09T10:00:00Z' }), task({ id: '2', title: 'Auth', status: 'review', assigneeId: 'me', statusChangedAt: '2026-11-09T11:00:00Z' }),
    task({ id: '3', title: 'Old', status: 'done', assigneeId: 'me', statusChangedAt: '2026-11-01T10:00:00Z' }), task({ id: '4', title: 'Theirs', status: 'done', assigneeId: 'bob', statusChangedAt: '2026-11-09T10:00:00Z' })];
  const a = weekActivity(ts as any, 'me', since);
  assert.deepEqual([a.done.map((t) => t.title), a.review.map((t) => t.title), a.doing.length], [['Dashboard'], ['Auth'], 0]);
  assert.equal(activityDraft(a), 'Finished Dashboard; sent Auth for review');
  assert.equal(activityDraft({ done: [], review: [], doing: [task({ title: 'API' })] as any }), 'Working on API');
});

test('the focus is the earliest unfinished milestone: overdue first, then the one covering this week, then the next', async () => {
  const { focusMilestone } = await import('../../src/lib/roadmapPlan.ts');
  const start = new Date('2026-10-01T12:00:00Z'), now = new Date('2026-10-20T12:00:00Z');   // roadmap week 3
  const ms = (o: any) => ({ id: o.title, title: o.title, done: false, target: '', position: o.position, startWeek: o.s, endWeek: o.e, targetOn: o.due, ...o });
  const base = { roadmapStartedAt: start.toISOString(), sprintStartedAt: start.toISOString(), roadmapWeeks: 8 };
  const plan = [ms({ title: 'Design', position: 0, s: 1, e: 2, done: true }), ms({ title: 'Build', position: 1, s: 3, e: 4 }), ms({ title: 'Launch', position: 2, s: 5, e: 8 })];
  assert.deepEqual(focusMilestone({ ...base, milestones: plan } as any, now)?.milestone.title, 'Build');
  const late = [ms({ title: 'Design', position: 0, s: 1, e: 2, due: '2026-10-14' }), ...plan.slice(1)];
  const f = focusMilestone({ ...base, milestones: late } as any, now); assert.equal(f?.milestone.title, 'Design'); assert.equal(f?.overdue, true);
  assert.equal(focusMilestone({ ...base, milestones: plan.map((m) => ({ ...m, done: true })) } as any, now), null);
  assert.equal(focusMilestone({ roadmapWeeks: 8, milestones: plan } as any, now)?.milestone.title, 'Build', 'before the sprint starts: the first unfinished one');
});
