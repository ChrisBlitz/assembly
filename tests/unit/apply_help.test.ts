import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTRIBUTION_MAX, contributionDraft, hoursFit, week1Draft } from '../../src/lib/applyHelp.ts';

const role = (title: string, skills: string[] = []) => ({ title, skills });
test('the first-week draft is small and concrete, and points at the first unfinished milestone', () => {
  const d = week1Draft(role('Frontend Developer', ['React']), [{ title: 'Planning', done: true }, { title: 'Core screens', done: false }], 'Intermediate');
  assert.match(d, /build one screen for “Core screens”/); assert.ok(d.split(/\s+/).length <= 100);
});
test('beginners get a gentler start, and every kind of role gets a sensible first piece', () => {
  assert.match(week1Draft(role('Designer'), [], 'Beginner'), /^Get the project running on my machine and ask the team where to start, then sketch/);
  for (const t of ['Backend Engineer', 'Product Manager', 'Community lead']) assert.ok(week1Draft(role(t), [], 'Advanced').length > 30);
});
test('the contribution draft only claims skills the applicant really has, and stays within the limit', () => {
  const d = contributionDraft(role('Frontend Developer', ['React', 'TypeScript']), ['react', 'Figma', 'Python'], 'Advanced');
  assert.match(d, /I can bring react to the Frontend Developer role, plus Figma and Python\./); assert.ok(!/TypeScript/.test(d));
  assert.match(contributionDraft(role('ML', ['PyTorch']), [], 'Beginner'), /steady effort/);
  assert.ok(contributionDraft(role('X'.repeat(500)), ['a'], 'Any').length <= CONTRIBUTION_MAX);
});
test('hours are compared with what the role asks for, honestly and without judgement', () => {
  assert.deepEqual(hoursFit(10, 8), { text: '10 h/week · meets the 8 h this role asks for', ok: true });
  assert.deepEqual(hoursFit(4, 8), { text: '4 h/week · the role asks for 8 h', ok: false });
  assert.equal(hoursFit(undefined, 8), null);
});
