import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publicProfileUrl, publicShowcaseUrl, toPublicProfile, toPublicProject } from '../../src/lib/publicProfile.ts';

test('nothing from the database means no page', () => { assert.equal(toPublicProfile(null), null); });
test('a profile and its shipped projects are read with team credit, private teammates by role only', () => {
  const p = toPublicProfile({ name: 'Dana', handle: 'dana', headline: 'Builder', skills: ['React'], hue: 10, verified: true, projects: [{
    id: 'p1', name: 'Pulse', tagline: 't', shipped_at: '2026-12-01', tech: ['Go'], role: 'Founder', is_founder: true, my_work: [{ summary: 'Led it', url: 'https://x.dev' }],
    team: [{ role: 'Founder', is_founder: true, name: 'Dana', handle: 'dana', work: [] }, { role: 'Design', is_founder: false, name: null, handle: null, work: [] }] }] })!;
  assert.equal(p.verified, true); assert.equal(p.projects[0].myWork[0].url, 'https://x.dev');
  assert.equal(p.projects[0].team[1].name, undefined); assert.equal(p.projects[0].team[1].role, 'Design');
});
test('shareable links point at the live site', () => {
  assert.equal(publicProfileUrl('dana'), 'https://www.assemblyapp.dev/b/dana');
  assert.equal(publicShowcaseUrl('abc'), 'https://www.assemblyapp.dev/built/abc');
  assert.equal(toPublicProject({ id: 'x', name: 'n', shipped_at: 'd' }).team.length, 0);
});
