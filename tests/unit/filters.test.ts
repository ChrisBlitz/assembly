import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { activeFilterCount, clearFilters, matchesFilters, matchingRoles, rememberSearch, resetAllFilters, setFilters, TIMES } from '@/lib/exploreFilters';
import { ago, project, role } from './fixtures.ts';

import React from 'react';
import { renderToString } from 'react-dom/server';
import { useExploreFilters } from '@/lib/exploreFilters';
/** Reads the real module-level filter store by rendering a tiny component that uses the hook. */
const current = (): any => { let v: any; const C = () => { v = useExploreFilters(); return null; }; renderToString(React.createElement(C)); return v; };
// A complete filter object for matchesFilters.
const base = (o: Record<string, unknown> = {}): any => ({ query: '', categories: [], stages: [], techs: [], roles: [], needsMySkills: false, time: null, openOnly: false, activeOnly: false, showDormant: false, remote: false, international: false, country: null, experience: null, nearMe: false, sort: 'for-you', recent: [], ...o });
beforeEach(() => resetAllFilters());

test('no filters: an active project passes; dormant is hidden by default', () => {
  assert.equal(matchesFilters(project(), base()), true);
  assert.equal(matchesFilters(project({ lifecycle: 'dormant' }), base()), false);
  assert.equal(matchesFilters(project({ lifecycle: 'dormant' }), base({ showDormant: true })), true);
});
test('category and stage', () => {
  assert.equal(matchesFilters(project({ category: 'Robotics' }), base({ categories: ['Robotics', 'Hardware'] })), true);
  assert.equal(matchesFilters(project({ category: 'Games' }), base({ categories: ['Robotics'] })), false);
  assert.equal(matchesFilters(project({ stage: 'idea' }), base({ stages: ['building'] })), false);
});
test('weekly commitment buckets are exclusive and cover every value', () => {
  for (const h of [1, 5, 6, 10, 11, 40]) assert.equal(TIMES.filter((t) => t.test(h)).length, 1, `${h}h falls in exactly one bucket`);
  // The time filter is about the SEAT: the role's own hours, else the project's (the card shows this same figure).
  assert.equal(matchesFilters(project({ weeklyHours: 12, roles: [role({ hoursPerWeek: 4 })] }), base({ time: 'light' })), true);
  assert.equal(matchesFilters(project({ weeklyHours: 4, roles: [role({ hoursPerWeek: 12 })] }), base({ time: 'light' })), false);
  assert.equal(matchesFilters(project({ weeklyHours: 4, roles: [role({ hoursPerWeek: 12 })] }), base({ time: 'heavy' })), true);
  assert.equal(matchesFilters(project({ weeklyHours: 12, roles: [role({ hoursPerWeek: 0 })] }), base({ time: 'heavy' })), true, 'a role with no hours of its own uses the project\'s');
  assert.equal(matchesFilters(project({ weeklyHours: 12, roles: [role({ filled: true })] }), base({ time: 'heavy' })), true, 'no open seat: the project\'s own hours');
});
test('open roles only ignores filled roles', () => {
  assert.equal(matchesFilters(project({ roles: [role({ filled: true })] }), base({ openOnly: true })), false);
  assert.equal(matchesFilters(project({ roles: [role({ filled: true }), role({ id: 'r2', filled: false })] }), base({ openOnly: true })), true);
});
test('remote, international, country', () => {
  assert.equal(matchesFilters(project({ isRemote: false }), base({ remote: true })), false);
  assert.equal(matchesFilters(project({ acceptsInternational: false }), base({ international: true })), false);
  assert.equal(matchesFilters(project({ country: 'India' }), base({ country: 'India' })), true);
  assert.equal(matchesFilters(project({ country: 'India' }), base({ country: 'Japan' })), false);
});
test('experience: "Any" projects match every level', () => {
  assert.equal(matchesFilters(project({ experience: 'Any' }), base({ experience: 'Beginner' })), true);
  assert.equal(matchesFilters(project({ experience: 'Advanced' }), base({ experience: 'Beginner' })), false);
  assert.equal(matchesFilters(project({ experience: 'Beginner' }), base({ experience: 'Beginner' })), true);
});
test('near me needs both countries, and a known country', () => {
  assert.equal(matchesFilters(project({ country: 'India' }), base({ nearMe: true }), undefined, 'India'), true);
  assert.equal(matchesFilters(project({ country: 'India' }), base({ nearMe: true }), undefined, 'Japan'), false);
  assert.equal(matchesFilters(project({ country: 'India' }), base({ nearMe: true }), undefined, undefined), false);
});
test('technology and role chips match case-insensitively; roles only count OPEN roles', () => {
  assert.equal(matchesFilters(project({ techStack: ['Python'] }), base({ techs: ['python'] })), true);
  assert.equal(matchesFilters(project({ techStack: ['Go'] }), base({ techs: ['Rust'] })), false);
  assert.equal(matchesFilters(project({ roles: [role({ title: 'Designer', filled: true })] }), base({ roles: ['Designer'] })), false);
  assert.equal(matchesFilters(project({ roles: [role({ title: 'Designer' })] }), base({ roles: ['designer'] })), true);
});
test('"needs my skills" requires an open role that uses one of my skills', () => {
  const p = project({ roles: [role({ skills: ['React'] })] });
  assert.equal(matchesFilters(p, base({ needsMySkills: true }), undefined, undefined, ['react']), true);
  assert.equal(matchesFilters(p, base({ needsMySkills: true }), undefined, undefined, ['Rust']), false);
  assert.equal(matchesFilters(p, base({ needsMySkills: true }), undefined, undefined, []), false);
  assert.equal(matchesFilters(p, base({ needsMySkills: true }), undefined, undefined, undefined), false);
});
test('active-only hides projects with no recent real progress', () => {
  assert.equal(matchesFilters(project({ lastProgressAt: ago(60), lastActivityAt: ago(0) }), base({ activeOnly: true })), false, 'edits today must not count as activity');
  assert.equal(matchesFilters(project({ lastProgressAt: ago(2) }), base({ activeOnly: true })), true);
});
test('activeFilterCount adds up every active filter', () => {
  assert.equal(activeFilterCount(base()), 0);
  assert.equal(activeFilterCount(base({ categories: ['Games', 'Health'], techs: ['Go'], remote: true, time: 'light', needsMySkills: true })), 6);
});
test('clearFilters resets search + facets but keeps recent searches and the sort choice', () => {
  rememberSearch('react');
  setFilters({ query: 'x', remote: true, techs: ['Go'], categories: ['Games'], needsMySkills: true, sort: 'new' });
  assert.equal(activeFilterCount(current()), 4);
  clearFilters();
  const s = current();
  assert.equal(s.query, ''); assert.equal(activeFilterCount(s), 0); assert.deepEqual(s.recent, ['react']); assert.equal(s.sort, 'new');
});
test('resetAllFilters (used on sign-out) clears everything, including recents', () => {
  rememberSearch('react'); setFilters({ remote: true, sort: 'trending' });
  resetAllFilters();
  const s = current();
  assert.deepEqual(s.recent, []); assert.equal(s.sort, 'for-you'); assert.equal(s.remote, false);
});
test('rememberSearch ignores tiny queries, de-duplicates case-insensitively, newest first, keeps 5', () => {
  for (const q of ['a', ' ', 'react', 'REACT', 'go lang', 'rust', 'swift', 'kotlin', 'python']) rememberSearch(q);
  const r = current().recent;
  assert.deepEqual(r, ['python', 'kotlin', 'swift', 'rust', 'go lang']);
  rememberSearch('swift');
  assert.equal(current().recent[0], 'swift'); assert.equal(current().recent.length, 5);
});

test('role, needs-my-skills and time must all be true of the SAME open seat', () => {
  const p = project({ roles: [role({ id: 'a', title: 'Product Designer', skills: ['Figma'], hoursPerWeek: 6 }), role({ id: 'b', title: 'Frontend Engineer', skills: ['React'], hoursPerWeek: 12 })] });
  // "Design" is open on seat a; "needs my React" is only true of seat b: no single seat is both, so the project does not match.
  assert.equal(matchesFilters(p, base({ roles: ['Design'], needsMySkills: true }), undefined, undefined, ['React']), false);
  assert.equal(matchesFilters(p, base({ roles: ['Design'], needsMySkills: true }), undefined, undefined, ['Figma']), true);
  // 6-10h is true of seat a only; Frontend is seat b only.
  assert.equal(matchesFilters(p, base({ roles: ['Frontend'], time: 'medium' })), false);
  assert.equal(matchesFilters(p, base({ roles: ['Design'], time: 'medium' })), true);
  // The card's seat: only roles that passed every seat filter.
  assert.deepEqual(matchingRoles(p, base({ roles: ['Design'] })).map((r) => r.id), ['a']);
  assert.deepEqual(matchingRoles(p, base()).map((r) => r.id), ['a', 'b']);
  assert.deepEqual(matchingRoles(p, base({ time: 'heavy' })).map((r) => r.id), ['b']);
});
