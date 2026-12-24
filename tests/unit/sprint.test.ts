import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canStart, checklistProgress, cycleCloses, cycleEnd, cycleStart, launchpadLinks, sprintClock, startChecks, weekGroups, weekRange, plannedDays, suggestEvidence, REVIEW, EVIDENCE_TYPES } from '@/lib/sprint';

const utc = (s: string) => Date.parse(s);
const ms = (id: string, phase: string | undefined, done = false, o: Record<string, unknown> = {}): any => ({ id, title: 'T' + id, done, target: '', phase, ...o });

test('the weekly cycle runs Sunday 12:00 UTC to the next, exactly like the database', () => {
  assert.equal(new Date(cycleStart(utc('2026-11-08T11:59:59Z'))).toISOString(), '2026-11-01T12:00:00.000Z');
  assert.equal(new Date(cycleStart(utc('2026-11-08T12:00:00Z'))).toISOString(), '2026-11-08T12:00:00.000Z');
  assert.equal(new Date(cycleStart(utc('2026-11-14T23:59:59Z'))).toISOString(), '2026-11-08T12:00:00.000Z');
  assert.equal(new Date(cycleEnd(utc('2026-11-10T09:00:00Z'))).toISOString(), '2026-11-15T12:00:00.000Z');
  for (let d = 0; d < 60; d++) { const c = new Date(cycleStart(utc('2026-01-01T00:00:00Z') + d * 86_400_000)); assert.equal(c.getUTCDay(), 0); assert.equal(c.getUTCHours(), 12); }
});
test('the check-in closing time reads in days, then hours, then "within the hour"', () => {
  assert.equal(cycleCloses(utc('2026-11-08T12:00:01Z')), 'Closes Sunday 12:00 UTC · in 6 days');
  assert.equal(cycleCloses(utc('2026-11-14T20:00:00Z')), 'Closes Sunday 12:00 UTC · in 16 hours');
  assert.equal(cycleCloses(utc('2026-11-15T11:30:00Z')), 'Closes Sunday 12:00 UTC · within the hour');
});
test('the founder can start with only a teammate: GitHub, Figma and Discord are all optional', () => {
  const base: any = { githubUrl: 'https://github.com/a/b', figmaUrl: 'https://figma.com/f', discordUrl: 'https://discord.gg/x', team: [{ userId: 'o' }, { userId: 'b' }] };
  assert.equal(canStart(base), true);
  assert.equal(canStart({ team: base.team } as any), true, 'no tool links at all');
  assert.equal(canStart({ ...base, team: [{ userId: 'o' }] }), false, 'the founder alone cannot start');
  assert.deepEqual(startChecks({ team: [{ userId: 'o' }] } as any).filter((c) => !c.ok).map((c) => c.key), ['team']);
  assert.equal(startChecks(base).length, 1);
});
test('the proposed sprint length is shown as a plan, and falls back to 30 days', () => {
  assert.equal(plannedDays({ sprintDays: 14 } as any), 14);
  assert.equal(plannedDays({ sprintEndsOn: '2026-11-15', createdAt: '2026-11-01T10:00:00Z' } as any), 14);
  assert.equal(plannedDays({ sprintEndsOn: '2026-11-03', createdAt: '2026-11-01T10:00:00Z' } as any), 30, 'too short to be a real proposal');
  assert.equal(plannedDays({} as any), 30);
});
test('the launchpad shows only the tools that were added, naming Slack or Discord from the link', () => {
  const l = launchpadLinks({ githubUrl: 'https://github.com/a/b', figmaUrl: undefined, discordUrl: 'https://myteam.slack.com/join/x' } as any);
  assert.deepEqual(l.map((x) => x.label), ['GitHub Repo', 'Slack']);
  assert.equal(launchpadLinks({ discordUrl: 'https://discord.gg/abc' } as any)[0].label, 'Discord');
  assert.deepEqual(launchpadLinks({ githubUrl: '  ', figmaUrl: '', discordUrl: undefined } as any), [], 'blank links are not tools');
  assert.deepEqual(launchpadLinks({ figmaUrl: 'https://figma.com/f' } as any).map((x) => x.key), ['figma']);
});
test('the sprint clock: day N of the total, days left, and what it says once it is over', () => {
  const p = { sprintStartedAt: '2026-11-01T09:00:00', sprintEndsOn: '2026-12-01' };
  assert.equal(sprintClock({}, new Date('2026-11-08T12:00:00')), null);
  assert.deepEqual(sprintClock(p, new Date('2026-11-08T12:00:00')), { startsOn: '2026-11-01', endsOn: '2026-12-01', day: 8, total: 30, left: 23, over: false, label: 'Day 8 of 30 · 23 days left' });
  assert.equal(sprintClock(p, new Date('2026-12-01T10:00:00'))!.label, 'Day 30 of 30 · ends today');
  assert.equal(sprintClock(p, new Date('2026-12-04T10:00:00'))!.label, 'Sprint ended 3 days ago'); assert.equal(sprintClock(p, new Date('2026-12-02T10:00:00'))!.label, 'Sprint ended 1 day ago');
  assert.equal(sprintClock(p, new Date('2026-11-01T10:00:00'))!.label, 'Day 1 of 30 · 30 days left');
});
test('each week covers a quarter of the sprint', () => {
  assert.match(weekRange(1, '2026-11-01', '2026-12-01'), /Nov 1 – Nov 9/); assert.match(weekRange(4, '2026-11-01', '2026-12-01'), /Nov 24 – Dec 1/);
  assert.match(weekRange(2, '2026-11-01', '2026-11-15'), /Nov 5 – Nov 8/);
});
test('the checklist groups Week 1 to 4 first, in order, then anything older under its own heading; progress counts done items', () => {
  const p: any = { sprintStartedAt: '2026-11-01T09:00:00', sprintEndsOn: '2026-12-01', milestones: [ms('a', 'Week 2'), ms('b', 'Week 1', true), ms('c', 'Launch'), ms('d', 'Week 1'), ms('e', undefined, true), ms('f', 'Week 4')] };
  const g = weekGroups(p);
  assert.deepEqual(g.map((x) => x.name), ['Week 1', 'Week 2', 'Week 4', 'Launch', 'Milestones']);
  assert.deepEqual(g[0].items.map((i) => i.id), ['b', 'd']); assert.equal(g[0].done, 1); assert.ok(g[0].range && /Nov/.test(g[0].range)); assert.equal(g[3].range, undefined, 'only Week 1-4 have dates');
  assert.deepEqual(checklistProgress(g), { total: 6, done: 2, pct: 2 / 6 });
  assert.deepEqual(weekGroups({ milestones: [], sprintStartedAt: undefined, sprintEndsOn: undefined } as any), []); assert.equal(checklistProgress([]).pct, 0);
});
test('before the sprint starts the weeks have no dates yet', () => {
  assert.equal(weekGroups({ milestones: [ms('a', 'Week 1')], sprintStartedAt: undefined, sprintEndsOn: '2026-12-01' } as any)[0].range, undefined);
});

test('evidence suits the role: designers start on Figma, product people on a document, engineers on a pull request; GitHub is never the only choice', () => {
  assert.equal(suggestEvidence('Product Designer'), 'figma'); assert.equal(suggestEvidence('UI/UX Designer'), 'figma');
  assert.equal(suggestEvidence('Product Manager'), 'document'); assert.equal(suggestEvidence('Backend Developer'), 'github_pr');
  assert.equal(suggestEvidence('Community lead'), 'document', 'community and writing roles share documents'); assert.equal(suggestEvidence('Generalist'), 'other');
  assert.deepEqual(EVIDENCE_TYPES, ['github_pr', 'commit', 'live_app', 'figma', 'document', 'other']);
});
test('review labels say self-reported and never claim Assembly verified anything', () => {
  assert.match(REVIEW.pending.hint, /Self-reported/); assert.match(REVIEW.disputed.hint, /does not count/);
  for (const r of Object.values(REVIEW)) assert.doesNotMatch(`${r.label} ${r.hint}`, /verified/i);
});
