import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isListed, takesApplications } from '../../src/lib/projectState.ts';
import { rankProjects } from '../../src/lib/recommend.ts';
import { similarProjects } from '../../src/lib/discovery.ts';
import { project, role, user } from './fixtures.ts';

const me = user({ id: 'me', skills: ['React'] });
const live = project({ id: 'live', roles: [role()] });
const draft = project({ id: 'draft', isDraft: true, roles: [role()] });
const archived = project({ id: 'arch', archivedAt: new Date().toISOString(), roles: [role()] });

test('only published, un-archived projects are listed or take applications', () => {
  assert.equal(isListed(live), true); assert.equal(isListed(draft), false); assert.equal(isListed(archived), false);
  assert.equal(takesApplications(live), true); assert.equal(takesApplications(draft), false); assert.equal(takesApplications(archived), false);
});
test('Discover and Home rankings never include drafts or archived projects', () => {
  const { order } = rankProjects([live, draft, archived], me, []);
  assert.deepEqual(order.map((p) => p.id), ['live']);
});
test('"similar projects" never suggests a draft or an archived project', () => {
  const ids = similarProjects(project({ id: 'x' }), [live, draft, archived]).map((p) => p.id);
  assert.ok(!ids.includes('draft') && !ids.includes('arch'));
});
test('a project from an older database (no draft field) counts as published', () => { assert.equal(isListed(project({ id: 'old' })), true); });
