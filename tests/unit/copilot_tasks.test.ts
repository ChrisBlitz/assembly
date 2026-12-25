import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  APPLICATION_SCHEMA, DRAFT_SCHEMA, REWRITE_SCHEMA, TASKS_SCHEMA, TURN_SCHEMA, chatMessages, cleanChat, cleanSection, draftMissing, draftReady, emptyDraft,
  mergeSection, normalizeApplication, normalizeDraft, normalizeRewrite, normalizeTasks,
} from '../../supabase/functions/_shared/copilotTasks.ts';

const full = () => normalizeDraft({
  name: 'StudyMate', tagline: 'Turns lecture notes into quizzes that adapt to what you get wrong', category: 'Education',
  problem_and_solution: 'Students spend hours rewriting notes into flashcards and still study the wrong things. StudyMate turns uploaded notes into short quizzes.', audience: 'First-year students', vision: 'A study coach for every course',
  in_v1: ['Upload a PDF of notes', 'Get five questions back', 'See which topics you missed'], out_of_scope: ['Teacher accounts', 'Mobile app'], tech: ['React', 'Python'],
  roles: [{ title: 'Backend Engineer', skills: ['Python'], hours_per_week: 6, why: 'Owns the quiz generation API and the PDF parsing' }], roadmap_weeks: 6,
  milestones: [{ title: 'Upload and parse notes', goal: 'A PDF becomes text', start_week: 1, end_week: 2, tasks: [{ title: 'Build the upload screen', done_when: 'A PDF uploads' }] }, { title: 'Quiz', goal: 'g', start_week: 3, end_week: 9, tasks: [] }],
});

test('every structured-output schema closes its objects and requires every field', () => {
  const walk = (s: any): boolean => s.type === 'object' ? s.additionalProperties === false && [...s.required].sort().join() === Object.keys(s.properties).sort().join() && Object.values(s.properties).every(walk) : s.items ? walk(s.items) : true;
  for (const s of [DRAFT_SCHEMA, TURN_SCHEMA, APPLICATION_SCHEMA, REWRITE_SCHEMA, TASKS_SCHEMA]) assert.ok(walk(s));
});
test('a draft is capped to what the database accepts; unknown categories are dropped; weeks always fit', () => {
  const d = normalizeDraft({ name: 'x'.repeat(99), category: 'Crypto', problem_and_solution: 'w '.repeat(500), in_v1: Array(20).fill('i'.repeat(200)), roadmap_weeks: 99, milestones: [{ title: 't', start_week: 50, end_week: 1 }] });
  assert.equal(d.name.length, 60); assert.equal(d.category, ''); assert.equal(d.problem_and_solution.split(' ').length, 300); assert.equal(d.in_v1.length, 8); assert.equal(d.in_v1[0].length, 90);
  assert.equal(d.roadmap_weeks, 26); assert.ok(d.milestones[0].start_week <= d.milestones[0].end_week && d.milestones[0].end_week <= 26);
  assert.deepEqual(normalizeDraft(null), emptyDraft());
});
test('rewriting one section keeps every other section exactly', () => {
  const cur = full(); const next = { ...emptyDraft(), tagline: 'A brand new pitch that is long enough to count here', name: 'CHANGED' };
  const m = mergeSection(cur, normalizeDraft(next), 'tagline');
  assert.equal(m.tagline, 'A brand new pitch that is long enough to count here'); assert.equal(m.name, 'StudyMate'); assert.deepEqual(m.milestones, cur.milestones); assert.deepEqual(m.roles, cur.roles);
});
test('a section rewrite needs a known section and something to work from', () => {
  assert.equal(cleanSection({ section: 'password', draft: full() }).ok, false);
  assert.equal(cleanSection({ section: 'tagline', draft: emptyDraft() }).ok, false);
  assert.equal(cleanSection({ section: 'tagline', draft: full(), instruction: 'shorter' }).ok, true);
});
test('a chat turn needs the person to have spoken last; the conversation is merged to alternate and carries the current draft', () => {
  assert.equal(cleanChat({ messages: [{ role: 'assistant', text: 'Hi' }] }).ok, false);
  const c = cleanChat({ messages: [{ role: 'assistant', text: 'What are you building?' }, { role: 'user', text: 'A quiz app' }, { role: 'user', text: 'for students' }], draft: full() });
  assert.ok(c.ok); const m = chatMessages((c as any).messages, (c as any).draft);
  assert.equal(m.length, 1); assert.equal(m[0].role, 'user'); assert.match(m[0].content, /A quiz app\n\nfor students/); assert.match(m[0].content, /current project draft/); assert.match(m[0].content, /StudyMate/);
});
test('"ready to review" uses the same minimums as the manual form', () => {
  assert.equal(draftReady(full()), true);
  const missing = draftMissing({ ...full(), tagline: 'too short', roles: [] });
  assert.ok(missing.includes('a one-line pitch of at least 30 characters') && missing.includes('at least one role you need'));
  assert.ok(draftMissing(emptyDraft()).length >= 8);
});
test('application help is capped to the apply form’s limits', () => {
  const a = normalizeApplication({ matching_skills: Array(20).fill('React'), answers: { note: 'n'.repeat(900), contribution: 'c'.repeat(900), first_week: 'w '.repeat(300) } });
  assert.equal(a.matching_skills.length, 6); assert.equal(a.answers.note.length, 300); assert.equal(a.answers.contribution.length, 200); assert.equal(a.answers.first_week.split(' ').length, 50); assert.deepEqual(a.could_contribute, []);
  assert.deepEqual(normalizeApplication(null).gaps, []);
});
test('suggested tasks never repeat an existing task or each other; a vague milestone returns a question instead', () => {
  const r = normalizeTasks({ tasks: [{ title: 'Build the upload screen', done_when: 'x' }, { title: 'Write the parser', done_when: 'y' }, { title: 'write the parser', done_when: 'z' }], question: 'ignored' }, ['Build the upload screen']);
  assert.deepEqual(r.tasks.map((t) => t.title), ['Write the parser']); assert.equal(r.question, '');
  assert.equal(normalizeTasks({ tasks: [], question: 'What does "polish" mean here?' }, []).question, 'What does "polish" mean here?');
});
test('an improved description stays within 300 words; a pitch within 140 characters', () => {
  assert.ok(normalizeRewrite('description', { text: 'w '.repeat(600) }).text.split(' ').length <= 300);
  assert.equal(normalizeRewrite('tagline', { text: 't'.repeat(300) }).text.length, 140);
});
