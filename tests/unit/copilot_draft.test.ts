import assert from 'node:assert/strict';
import { test } from 'node:test';
import { descriptionOf, draftMissing as clientMissing, draftToProject, emptyDraft as clientEmpty, type ProjectDraft as ClientDraft } from '../../src/lib/copilotDraftModel.ts';
import { DRAFT_SCHEMA, draftMissing as serverMissing, emptyDraft as serverEmpty, normalizeDraft, type ProjectDraft as ServerDraft } from '../../supabase/functions/_shared/copilotTasks.ts';
import { roadmapErrors } from '../../src/lib/roadmapPlan.ts';
import { blueprintErrors } from '../../src/lib/blueprint.ts';

const d = normalizeDraft({ name: 'StudyMate', tagline: 'Turns lecture notes into quizzes that adapt to what you get wrong', category: 'Education',
  problem_and_solution: 'Students spend hours rewriting notes into flashcards and still study the wrong things. StudyMate turns notes into quizzes.', audience: 'First-year students', vision: 'A study coach for every course',
  in_v1: ['Upload a PDF of notes', 'Get five questions back'], out_of_scope: ['Teacher accounts'], tech: ['React'], roles: [{ title: 'Backend', skills: ['Python'], hours_per_week: 6, why: 'Owns the quiz API and the parsing' }], roadmap_weeks: 6,
  milestones: [{ title: 'Upload', goal: 'A PDF becomes text', start_week: 1, end_week: 9, tasks: [{ title: 'Build the upload screen', done_when: 'ok' }] }] });

test('the app’s copy of the draft shape matches the server’s', () => {
  const s: ServerDraft = d; const c: ClientDraft = s; const back: ServerDraft = c; assert.ok(back);
  assert.deepEqual(Object.keys(clientEmpty()).sort(), [...DRAFT_SCHEMA.required].sort());
  assert.deepEqual(clientEmpty(), serverEmpty());
  for (const x of [d, clientEmpty(), { ...d, roles: [] }, { ...d, tagline: 'short' }]) assert.deepEqual(clientMissing(x), serverMissing(x as ServerDraft));
});
test('a complete draft becomes a project the manual form’s own checks accept', () => {
  const p = draftToProject(d, { country: 'India' });
  assert.deepEqual(blueprintErrors({ title: p.name, pitch: p.tagline, problem: p.description, mvpIn: p.mvpIn ?? '', mvpOut: p.mvpOut ?? '' }), {});
  assert.equal(roadmapErrors(p.milestones.map((m: any, i: number) => ({ key: String(i), title: m.title, details: m.details, startWeek: m.startWeek, endWeek: m.endWeek, tasks: m.tasks })), p.roadmapWeeks ?? 8), null);
  assert.equal(p.country, 'India'); assert.equal(p.milestones[0].endWeek, 6); assert.equal(p.roles[0].workMode, 'remote');
});
test('the description combines problem, audience and vision within 300 words', () => {
  assert.match(descriptionOf(d), /^Students spend[\s\S]*Who it’s for: First-year students[\s\S]*Where it could go: A study coach/);
  assert.ok(descriptionOf({ ...d, problem_and_solution: 'w '.repeat(400) }).split(/\s+/).length <= 300);
});
