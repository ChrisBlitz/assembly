import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasContent, parseStudioDraft, STUDIO_DRAFT_VERSION, studioDraftKey, type StudioDraft } from '@/components/project-form/studioDraft';

const base = (o: Partial<StudioDraft> = {}): StudioDraft => ({
  v: STUDIO_DRAFT_VERSION, at: 1700000000000, step: 1, maxStep: 1, title: 'Doc Bot', pitch: 'Quizzes from your notes', category: 'AI / ML', description: '', mvpIn: '', mvpOut: '', sprintDays: 30,
  links: { github: '', figma: '', discord: '' }, stage: 'idea', roles: ['Frontend Developer'], roleInfo: { 'Frontend Developer': { hours: 6, description: 'UI', skills: 'React' } },
  collab: { isRemote: true, acceptsInternational: true, communication: '', languages: ['English'], country: null }, roadmapWeeks: 8, drafts: [], roadmapTouched: false, tech: ['React'], projHours: 8, level: 'Any', templateId: null, ...o,
});

test('a saved draft comes back exactly', () => { const d = base(); assert.deepEqual(parseStudioDraft(JSON.stringify(d)), d); });
test('every user has their own key, so a shared device never mixes drafts', () => { assert.notEqual(studioDraftKey('a'), studioDraftKey('b')); assert.ok(studioDraftKey('a').includes('a')); });
test('unreadable, empty, wrong-version and non-object drafts are dropped, never thrown', () => {
  for (const raw of [null, undefined, '', '{not json', '[]', '"x"', '123', JSON.stringify({ ...base(), v: 0 }), JSON.stringify({ ...base(), v: 99 }), JSON.stringify(base({ title: '', pitch: '', roles: [], category: null }))]) assert.equal(parseStudioDraft(raw as any), null);
});
test('damaged fields are repaired or defaulted instead of crashing the form', () => {
  const d = parseStudioDraft(JSON.stringify({ ...base(), title: 42, category: 'Nonsense', level: 'Wizard', stage: 'x', step: 99, sprintDays: 900, roles: ['A', 7, null], roleInfo: 'bad', drafts: [null, 5, { title: 'Ok', startWeek: 'x', tasks: [1, 'a'] }], collab: 'oops' }))!;
  assert.ok(d); assert.equal(d.title, ''); assert.equal(d.category, null); assert.equal(d.level, 'Any'); assert.equal(d.stage, 'idea'); assert.equal(d.step, 4); assert.equal(d.sprintDays, 30);
  assert.deepEqual(d.roles, ['A']); assert.equal(d.roleInfo.A.hours, 5); assert.equal(d.drafts.length, 1); assert.deepEqual(d.drafts[0].tasks, ['a']); assert.equal(d.collab.isRemote, true);
});
test('limits are enforced on restore: at most 4 roles, text is cut to the same maximums the form allows', () => {
  const d = parseStudioDraft(JSON.stringify({ ...base(), roles: ['1', '2', '3', '4', '5', '6'], title: 'x'.repeat(200) }))!;
  assert.equal(d.roles.length, 4); assert.equal(d.title.length, 60);
});
test('an untouched form is not worth keeping', () => { assert.equal(hasContent(base({ title: '', pitch: '', roles: [], category: null })), false); assert.equal(hasContent(base({ title: 'x' })), true); });
