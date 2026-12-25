import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAN_LIMITS, PLAN_SCHEMA, bulletList, cleanInput, costUsd, normalizePlan, userMessage } from '../../supabase/functions/_shared/copilotPlan.ts';

const IDEA = 'Students waste hours rewriting lecture notes into flashcards. Upload notes, get quizzes that adapt to what you get wrong.';

test('input: a real idea passes; too little is refused with a plain reason; lengths are capped', () => {
  const ok = cleanInput({ idea: IDEA, name: 'StudyMate', pitch: 'Quizzes from your notes', category: 'Education', weeks: 99, hoursPerWeek: 0, skills: ['React', 'x'.repeat(200)] });
  assert.equal(ok.ok, true);
  if (ok.ok) { assert.equal(ok.input.weeks, PLAN_LIMITS.weeksMax); assert.equal(ok.input.hoursPerWeek, 1); assert.equal(ok.input.skills![1].length, 40); }
  const bad = cleanInput({ idea: 'an app' });
  assert.equal(bad.ok, false);
  assert.equal(cleanInput({ name: 'StudyMate', pitch: 'Quizzes from your lecture notes', idea: '' }).ok, true);   // the Idea step alone is enough
  assert.equal(cleanInput({ idea: 'x'.repeat(9000) }).ok && (cleanInput({ idea: 'x'.repeat(9000) }) as any).input.idea.length, 2000);
});
test('input: a revision needs the old plan and what to change', () => {
  assert.equal(cleanInput({ mode: 'revise', idea: IDEA }).ok, false);
  const r = cleanInput({ mode: 'revise', idea: IDEA, previous: { milestones: [] }, change: 'Make it 6 weeks' });
  assert.equal(r.ok, true);
  if (r.ok) assert.match(userMessage(r.input), /Change it as follows.*6 weeks/);
});
test('the message for Claude carries the founder’s words and context, and only what was given', () => {
  const r = cleanInput({ idea: IDEA, name: 'StudyMate', audience: 'First-year students', weeks: 8 });
  assert.ok(r.ok); const m = userMessage((r as any).input);
  assert.match(m, /StudyMate/); assert.match(m, /First-year students/); assert.match(m, /Weeks the founder wants for V1: 8/); assert.doesNotMatch(m, /Hours a week/);
});
test('the schema closes every object and requires every field (as structured outputs require)', () => {
  const walk = (s: any): boolean => s.type !== 'object' ? (s.items ? walk(s.items) : true)
    : s.additionalProperties === false && JSON.stringify([...s.required].sort()) === JSON.stringify(Object.keys(s.properties).sort()) && Object.values(s.properties).every(walk);
  assert.ok(walk(PLAN_SCHEMA));
});
test('a plan is capped to what the form and database accept, and weeks always fit', () => {
  const p = normalizePlan({
    problem_and_solution: 'word '.repeat(400), in_v1: Array(12).fill('x'.repeat(200)), out_of_scope: ['a'], roadmap_weeks: 50,
    milestones: Array(15).fill({ title: 't'.repeat(200), goal: 'g'.repeat(400), start_week: 40, end_week: 2, tasks: Array(14).fill({ title: 'k'.repeat(300), done_when: 'd' }) }),
    roles: Array(6).fill({ title: 'Backend', skills: Array(9).fill('Go'), hours_per_week: 200, why: 'w' }), risks: [], first_week: [],
  });
  assert.equal(p.problem_and_solution.split(' ').length, 300); assert.equal(p.in_v1.length, 8); assert.equal(p.in_v1[0].length, 90);
  assert.equal(p.roadmap_weeks, PLAN_LIMITS.weeksMax); assert.equal(p.milestones.length, PLAN_LIMITS.milestones);
  const m = p.milestones[0]; assert.equal(m.title.length, 120); assert.equal(m.goal.length, 300); assert.ok(m.start_week >= 1 && m.end_week >= m.start_week && m.end_week <= p.roadmap_weeks);
  assert.equal(m.tasks.length, PLAN_LIMITS.tasksPerMilestone); assert.equal(m.tasks[0].title.length, 120); assert.equal(p.roles.length, 4); assert.equal(p.roles[0].hours_per_week, 40); assert.equal(p.roles[0].skills.length, 6);
});
test('garbage in gives an empty but valid plan, never a crash', () => {
  const p = normalizePlan(null); assert.equal(p.milestones.length, 0); assert.equal(p.roadmap_weeks, 8);
  assert.equal(normalizePlan({ milestones: [{ title: '' }, { title: 'Real', tasks: [{ title: '' }, { title: 'Do it' }] }] }).milestones[0].tasks.length, 1);
});
test('scope lists become bullet text that fits the 600-character field without cutting an item', () => {
  const t = bulletList(Array(20).fill('Upload a PDF and get five questions back in under ten seconds'));
  assert.ok(t.length <= 600); assert.ok(t.startsWith('- ')); assert.ok(t.split('\n').every((l) => l.endsWith('seconds')));
});
test('cost is estimated conservatively from usage', () => {
  assert.equal(costUsd({ input_tokens: 2000, output_tokens: 6000 }), 0.16);
  assert.equal(costUsd({}), 0);
});
