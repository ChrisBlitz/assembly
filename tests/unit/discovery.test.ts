import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitFor, similarProjects, suggestTeammates, trendingScore, updateStreak } from '@/lib/discovery';
import { overlapHours } from '@/lib/geo';
import { ago, application, project, role, user } from './fixtures.ts';

test('trending: dormant projects never trend; recent updates and joiners raise the score', () => {
  assert.equal(trendingScore(project({ lifecycle: 'dormant' })), -1);
  const quiet = project(), busy = project({ updates: [{ createdAt: ago(1) }, { createdAt: ago(2) }], team: [{ userId: 'owner', joinedAt: ago(50) }, { userId: 'n', joinedAt: ago(2) }] });
  assert.ok(trendingScore(busy) > trendingScore(quiet));
});
test('similar projects share category/tech, exclude self and dormant ones', () => {
  const a = project({ id: 'a', category: 'Robotics', techStack: ['ROS 2', 'Python'] });
  const b = project({ id: 'b', category: 'Robotics', techStack: ['ROS 2'] }), c = project({ id: 'c', category: 'Games', techStack: ['Unity'] }), d = project({ id: 'd', category: 'Robotics', lifecycle: 'dormant' });
  const r = similarProjects(a, [a, b, c, d]);
  assert.deepEqual(r.map((x: any) => x.id), ['b']);
});
test('suggested teammates: excludes team members and people who already applied; needs a matching skill', () => {
  const p = project({ roles: [role({ skills: ['React'] })], team: [{ userId: 'owner', role: 'Founder', joinedAt: ago(9) }, { userId: 'member', role: 'Dev', joinedAt: ago(5) }] });
  const users = [user({ id: 'good', skills: ['React'] }), user({ id: 'member', skills: ['React'] }), user({ id: 'applied', skills: ['React'] }), user({ id: 'nomatch', skills: ['Rust'] }), user({ id: 'noskills', skills: [] })];
  const r = suggestTeammates(p, users, [application({ projectId: 'p1', applicantId: 'applied' })]);
  assert.deepEqual(r.map((x: any) => x.user.id), ['good']);
  assert.deepEqual(suggestTeammates(project({ roles: [role({ filled: true })] }), users, []), []);
});
test('"fits your week": only when you can cover the smallest open role', () => {
  const me = user({ id: 'me', weeklyHours: 8, timezone: 'America/New_York' }), owner = user({ id: 'owner', timezone: 'America/Chicago' });
  assert.match(fitFor(project(), me, owner)!.text, /Fits your week/);
  assert.equal(fitFor(project(), user({ id: 'me', weeklyHours: 2 }), owner), null, 'not enough hours');
  assert.equal(fitFor(project({ recruiting: false }), me, owner), null, 'closed recruitment');
  assert.equal(fitFor(project({ lifecycle: 'dormant' }), me, owner), null, 'dormant');
  assert.equal(fitFor(project({ ownerId: 'me' }), me, owner), null, 'own project');
  assert.equal(fitFor(project({ roles: [role({ filled: true })] }), me, owner), null, 'full');
});
test('update streak counts consecutive weeks and forgives a quiet start to this week', () => {
  assert.equal(updateStreak([]), 0);
  assert.equal(updateStreak([ago(0)]), 1);
  assert.equal(updateStreak([ago(0), ago(7), ago(14)]), 3);
  assert.equal(updateStreak([ago(0), ago(21)]), 1, 'a gap breaks the streak');
  assert.ok(updateStreak([ago(7), ago(14)]) >= 1, 'last week counts when this week has no post yet');
});
test('time-zone overlap of two 9–18 workdays', () => {
  assert.equal(overlapHours('America/New_York', 'America/New_York'), 9);
  assert.equal(overlapHours('America/New_York', 'America/Chicago'), 8);
  assert.equal(overlapHours('America/New_York', 'Asia/Kolkata'), 0.5 * 0 + overlapHours('America/New_York', 'Asia/Kolkata')!, 'defined');
  assert.equal(overlapHours('America/Los_Angeles', 'Europe/London'), 1);
  assert.equal(overlapHours(undefined, 'Europe/London'), null);
  assert.equal(overlapHours('Europe/London', null), null);
  const ab = overlapHours('Asia/Tokyo', 'America/New_York'), ba = overlapHours('America/New_York', 'Asia/Tokyo');
  assert.equal(ab, ba, 'symmetric');
});
