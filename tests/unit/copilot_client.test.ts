import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bulletList as clientBullets, planToForm, type Plan as ClientPlan } from '../../src/lib/copilot.ts';
import { roadmapErrors } from '../../src/lib/roadmapPlan.ts';
import { PLAN_SCHEMA, bulletList as serverBullets, normalizePlan, type Plan as ServerPlan } from '../../supabase/functions/_shared/copilotPlan.ts';

test('a Copilot plan fills the Create form in shapes the form accepts', () => {
  const plan = normalizePlan({
    problem_and_solution: 'Students rewrite notes by hand. StudyMate turns notes into quizzes.', in_v1: ['Upload a PDF', 'Get 5 questions'], out_of_scope: ['Teacher accounts'], roadmap_weeks: 6,
    milestones: [{ title: 'Upload and parse notes', goal: 'A PDF becomes clean text', start_week: 1, end_week: 2, tasks: [{ title: 'Build the PDF upload screen', done_when: 'A 2-page PDF uploads' }] },
      { title: 'Quiz generation', goal: 'Five good questions per upload', start_week: 2, end_week: 9, tasks: [] }],
    roles: [{ title: 'Backend Engineer', skills: ['Python', 'FastAPI'], hours_per_week: 6, why: 'Owns the quiz API' }], risks: [], first_week: [],
  });
  const f = planToForm(plan, 'k');
  assert.equal(f.mvpIn, '- Upload a PDF\n- Get 5 questions'); assert.equal(f.roadmapWeeks, 6);
  assert.equal(f.drafts[0].key, 'k-0'); assert.deepEqual(f.drafts[0].tasks, ['Build the PDF upload screen']);
  assert.equal(f.drafts[1].endWeek, 6);                         // clamped to the roadmap
  assert.equal(roadmapErrors(f.drafts, f.roadmapWeeks), null);  // the form's own checks accept it
  assert.deepEqual(f.roles[0], { title: 'Backend Engineer', hours: 6, description: 'Owns the quiz API', skills: 'Python, FastAPI' });
});

test('the app’s copy of the plan rules matches the server’s', () => {
  const items = Array(30).fill('Upload a PDF and get five questions back');
  assert.equal(clientBullets(items), serverBullets(items));
  const sample: ServerPlan = normalizePlan({ milestones: [{ title: 'x', tasks: [{ title: 'y', done_when: 'z' }] }] });
  const asClient: ClientPlan = sample;               // compile-time: same shape both ways
  const back: ServerPlan = asClient; assert.ok(back);
  assert.deepEqual(Object.keys(sample).sort(), [...PLAN_SCHEMA.required].sort());
});
