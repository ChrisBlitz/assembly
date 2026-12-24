import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankProjects } from '@/lib/recommend';
import { searchScore, tokenize } from '@/lib/search';
import { matchesFilters } from '@/lib/exploreFilters';
import { suggestTeammates } from '@/lib/discovery';
import { teamFit } from '@/lib/compatibility';
import { pickStarters } from '@/lib/starterPicks';
import { ago, project, role, user } from './fixtures.ts';

// A large, varied dataset: the feed ranks, filters and searches all of it on the device.
const CATS = ['Software', 'AI / ML', 'Robotics', 'Hardware', 'Embedded', 'Aerospace', 'Games', 'Health'];
const TECH = ['React', 'Python', 'C++', 'TypeScript', 'Rust', 'Go', 'Arduino', 'ROS 2', 'PyTorch', 'Swift', 'CAD', 'Node.js'];
const N = 5000;
const projects = Array.from({ length: N }, (_, i) => project({
  id: 'p' + i, name: `Project ${i} ${TECH[i % 12]}`, tagline: `A ${CATS[i % 8]} project number ${i}`, category: CATS[i % 8], ownerId: 'o' + i,
  techStack: [TECH[i % 12], TECH[(i + 3) % 12], TECH[(i + 7) % 12]], team: [{ userId: 'o' + i, role: 'Founder', joinedAt: ago(40) }],
  roles: [role({ id: 'r' + i, skills: [TECH[i % 12]], hoursPerWeek: 4 + (i % 10), filled: i % 7 === 0 })], experience: ['Any', 'Beginner', 'Intermediate', 'Advanced'][i % 4],
  updates: i % 3 === 0 ? [{ id: 'u' + i, authorId: 'o' + i, createdAt: ago(i % 30), kind: 'progress', body: '' }] : [], lastProgressAt: ago(i % 60), lifecycle: i % 50 === 0 ? 'dormant' : 'active',
}));
const me = user({ id: 'me', skills: ['React', 'Python', 'TypeScript'], interests: ['Software', 'AI / ML'], weeklyHours: 8, experience: 'Intermediate' });
const people = Array.from({ length: 2000 }, (_, i) => user({ id: 'x' + i, skills: [TECH[i % 12], TECH[(i + 5) % 12]], weeklyHours: 4 + (i % 12) }));
const time = (fn: () => unknown) => { const t = performance.now(); fn(); return performance.now() - t; };

test(`ranking ${N} projects stays well under a frame-budget-friendly 400 ms`, () => {
  const ms = time(() => rankProjects(projects, me, [])); console.log(`    rankProjects(${N}): ${ms.toFixed(0)} ms`);
  assert.ok(ms < 400, `${ms.toFixed(0)} ms`);
});
test('searching and filtering 5,000 projects takes well under 200 ms per keystroke', () => {
  const toks = tokenize('react robotics');
  const ms = time(() => projects.filter((p) => matchesFilters(p, { query: '', categories: [], stages: [], techs: [], roles: [], needsMySkills: false, time: null, openOnly: true, activeOnly: false, showDormant: false, remote: false, international: false, country: null, experience: null, nearMe: false, sort: 'for-you', recent: [] } as any)).map((p) => searchScore(p, toks)));
  console.log(`    filter+search(${N}): ${ms.toFixed(0)} ms`); assert.ok(ms < 200, `${ms.toFixed(0)} ms`);
});
test('suggesting teammates from 2,000 people for one project is instant', () => {
  const ms = time(() => suggestTeammates(projects[1], people, [])); console.log(`    suggestTeammates(2000): ${ms.toFixed(1)} ms`); assert.ok(ms < 100);
});
test('starter picks over 5,000 projects is fast enough for the onboarding screen', () => {
  const ms = time(() => pickStarters(projects, me, [])); console.log(`    pickStarters(${N}): ${ms.toFixed(0)} ms`); assert.ok(ms < 600, `${ms.toFixed(0)} ms`);
});
test('team fit for a 50-person team is instant', () => {
  const team = people.slice(0, 50); const ms = time(() => { for (let i = 0; i < 200; i++) teamFit(me, projects[i], { team, role: projects[i].roles[0], self: true }); });
  console.log(`    teamFit x200 (50 people): ${ms.toFixed(0)} ms`); assert.ok(ms < 300);
});
test('ranking never throws on projects with missing optional data', () => {
  const sparse = { ...project(), roles: [], techStack: [], updates: [], milestones: [], team: [], tagline: '', description: '' };
  assert.doesNotThrow(() => rankProjects([sparse, { ...sparse, id: 'b', lastProgressAt: null }], me, []));
});
