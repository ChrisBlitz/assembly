import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badgeReason, canShip, rosterLine, shipChecks, sprintRanUnderAWeek } from '@/lib/ship';
import { BADGES, badgesOf } from '@/lib/badges';
import { describe as describeNotification } from '@/lib/notifications';
import { project } from './fixtures.ts';

const NOW = Date.parse('2026-11-20T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

test('shipping needs something people can open: a live link or a code repository, either one', () => {
  const sp: any = { sprintStartedAt: hoursAgo(500), demoUrl: 'https://app.example.com', githubUrl: 'https://github.com/a/b' };
  assert.equal(canShip(sp), true);
  assert.equal(canShip({ ...sp, githubUrl: undefined }), true, 'a live link alone'); assert.equal(canShip({ ...sp, demoUrl: '  ' }), true, 'a code link alone');
  assert.equal(canShip({ ...sp, demoUrl: undefined, githubUrl: undefined }), false, 'neither');
  assert.deepEqual(shipChecks({ ...sp, demoUrl: undefined, githubUrl: undefined }).filter((c) => !c.ok).map((c) => c.key), ['live']);
  const old: any = { sprintStartedAt: undefined, demoUrl: undefined, githubUrl: 'https://github.com/a/b' };
  assert.equal(canShip(old), true); assert.equal(canShip({ ...old, githubUrl: undefined }), false); assert.equal(shipChecks(old).length, 1);
});
test('a live link typed in the ship sheet counts before it is saved', () => {
  const sp: any = { sprintStartedAt: hoursAgo(500), demoUrl: undefined, githubUrl: undefined };
  assert.equal(canShip(sp), false); assert.equal(canShip(sp, 'https://app.example.com'), true);
});
test('on the showcase, their own words come first, then what they finished, then their role', () => {
  assert.deepEqual(rosterLine({ summary: '  Built auth and the Supabase schema ', built: ['Auth'], role: 'Backend' }), { text: 'Built auth and the Supabase schema', source: 'own' });
  assert.deepEqual(rosterLine({ summary: '', built: ['Auth'], role: 'Backend' }), { text: 'Delivered Auth', source: 'checklist' });
  assert.equal(rosterLine({ built: ['Auth', 'Wireframes'], role: 'x' }).text, 'Delivered Auth and Wireframes');
  assert.equal(rosterLine({ built: ['A', 'B', 'C', 'D'], role: 'x' }).text, 'Delivered A, B and 2 more');
  assert.deepEqual(rosterLine({ summary: ' ', built: [], role: 'Frontend Developer' }), { text: 'Frontend Developer', source: 'role' });
  assert.deepEqual(rosterLine({}), { text: '', source: 'role' });
});
test('anyone left out of the badge is told why, in plain words', () => {
  const r = (o: any) => ({ badgeEligible: false, checkins: 2, missedStreak: 0, ...o });
  assert.equal(badgeReason(r({ badgeEligible: true }), false), null); assert.equal(badgeReason(r({ badgeEligible: true }), true), null);
  // The badge is verified work only: time on the team, check-in counts and missed weeks no longer matter.
  assert.equal(badgeReason(r({ checkins: 0 }), false), 'No completed contribution yet'); assert.equal(badgeReason(r({ completed: 0 }), false), 'No completed contribution yet', 'In progress and Blocked do not count');
  assert.equal(badgeReason(r({ completed: 1, acknowledged: 0, pending: 1 }), false), 'Waiting for a teammate to acknowledge');
  assert.equal(badgeReason(r({ completed: 1, acknowledged: 0, pending: 0 }), false), 'No acknowledged contribution');
  assert.equal(badgeReason(r({ completed: 1, daysOnTeam: 2, missedStreak: 3, checkins: 1, acknowledged: 0, pending: 1 }), false), 'Waiting for a teammate to acknowledge');
});
test('a sprint under seven days old reads as too short, and a project with no sprint always does', () => {
  assert.equal(sprintRanUnderAWeek({ sprintStartedAt: hoursAgo(24 * 6.9) } as any, NOW), true); assert.equal(sprintRanUnderAWeek({ sprintStartedAt: hoursAgo(24 * 7.1) } as any, NOW), false); assert.equal(sprintRanUnderAWeek({} as any, NOW), true);
});
test('badges are found per person, newest first as given', () => {
  const all: any[] = [{ id: '1', userId: 'a', projectName: 'P', kind: 'builder_30', awardedAt: 't' }, { id: '2', userId: 'b', projectName: 'Q', kind: 'builder_30', awardedAt: 't' }];
  assert.deepEqual(badgesOf('a', all).map((b) => b.id), ['1']); assert.deepEqual(badgesOf('nobody', all), []); assert.equal(BADGES.builder_30.label, 'Verified Builder');
});
test('shipping notifications congratulate the badge-holders and tell the rest plainly', () => {
  const ctx: any = { users: [{ id: 'o', name: 'Olive' }], projects: [project({ id: 'p1', name: 'StudyMate' })], applications: [] };
  const n = (type: string): any => ({ id: 'x', type, actorId: 'o', projectId: 'p1', createdAt: 't' });
  const b = describeNotification(n('badge_earned'), ctx); assert.match(b.title, /Verified 30-Day Builder/); assert.match(b.body!, /StudyMate/); assert.equal(b.href, '/project/p1');
  const s = describeNotification(n('project_shipped'), ctx); assert.equal(s.title, 'StudyMate shipped'); assert.equal(s.href, '/project/p1');
});
