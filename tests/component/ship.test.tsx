import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ShipSheet } from '@/components/ShipSheet';
import { ShippedCaseStudy } from '@/components/ShippedCaseStudy';
import { ProofOfWorkCard } from '@/components/ProofOfWorkCard';
import Workspace from '@/app/workspace/[id]';
import PublicProfile from '@/app/u/[id]';
import { project, store, action, renderWithQuery } from './helpers';

const mockBadges: any[] = [];
const mockContribs: any[] = [];
jest.mock('@/lib/badges', () => ({ ...jest.requireActual('@/lib/badges'), useBadges: () => ({ badges: mockBadges, isLoading: false }) }));
jest.mock('@/lib/trust', () => ({ ...jest.requireActual('@/lib/trust'), useTrust: () => ({ isLoading: false, vouches: [], claims: [], confirmations: [], contributions: mockContribs }) }));
jest.mock('@/lib/ship', () => ({ ...jest.requireActual('@/lib/ship'), useShipPreview: jest.fn(() => ({ data: [], isLoading: false })) }));
jest.mock('@/lib/sprint', () => ({ ...jest.requireActual('@/lib/sprint'), usePulseStatus: () => ({ data: undefined, refetch: jest.fn(async () => {}) }) }));
const ship = () => require('@/lib/ship');
const person = (id: string, name: string, o: any = {}) => ({ id, name, handle: id, bio: '', headline: '', skills: [], interests: [], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], hue: 10, onboarded: true, ...o });
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const team = [{ userId: 'owner', role: 'Founder', joinedAt: hoursAgo(900) }, { userId: 'me', role: 'Frontend Developer', joinedAt: hoursAgo(800) }, { userId: 'bob', role: 'Backend Developer', joinedAt: hoursAgo(800) }];
const sprintP = (o: any = {}) => project({ id: 'p1', name: 'StudyMate', team, githubUrl: 'https://github.com/a/b', demoUrl: undefined, sprintStartedAt: hoursAgo(24 * 20), sprintEndsOn: '2026-12-30', roles: [], milestones: [], ...o });
const row = (userId: string, o: any = {}) => ({ userId, roleTitle: 'Dev', isOwner: false, checkins: 3, missedStreak: 0, summary: '', built: [], badgeEligible: true, completed: 2, daysOnTeam: 20, ...o });
const users = () => store().users;
const confirm = (alert: jest.SpyInstance, label: string) => { const call = alert.mock.calls[alert.mock.calls.length - 1]; return (call[2] as any[]).find((b) => b.text === label).onPress(); };

beforeEach(() => {
  jest.clearAllMocks(); mockBadges.length = 0; mockContribs.length = 0;
  const s = store(); s.me = person('owner', 'Olive Owner'); s.users = [s.me, person('me', 'Sam Lee', { handle: 'sam' }), person('bob', 'Bob Chen', { handle: 'bob' })]; s.applications = [];
  ship().useShipPreview.mockReturnValue({ data: [row('owner', { isOwner: true, roleTitle: 'Founder' }), row('me', { summary: 'Built auth and the Supabase schema' }), row('bob', { checkins: 0, badgeEligible: false })], isLoading: false });
  action('shipProject').mockResolvedValue(undefined); action('setProjectDemoUrl').mockResolvedValue(undefined);
});

describe('the ship sheet', () => {
  const open = (p: any = sprintP()) => renderWithQuery(<ShipSheet project={p} users={users()} visible onClose={jest.fn()} />);
  test('shipping needs a live link or a code repository; with neither, nothing can be sent yet', async () => {
    await open(sprintP({ githubUrl: undefined })); expect(screen.getByText('A live link or a code repository')).toBeTruthy(); expect(screen.getByText('Live product link')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('What did you ship, and who is it for?'), 'A note');
    await fireEvent.press(screen.getByText('Ship it')); expect(action('shipProject')).not.toHaveBeenCalled();
  });
  test('either link is enough: a code repository alone can ship', async () => {
    await open(); await fireEvent.changeText(screen.getByLabelText('What did you ship, and who is it for?'), 'A note');
    await fireEvent.press(screen.getByText('Ship it')); await waitFor(() => expect(action('shipProject')).toHaveBeenCalled());
  });
  test('the reasons for no badge are about verified work only: a completed contribution that a teammate acknowledged', async () => {
    ship().useShipPreview.mockReturnValue({ data: [row('owner', { isOwner: true }), row('me', { checkins: 1, completed: 1, acknowledged: 0, pending: 1, badgeEligible: false }), row('bob', { checkins: 3, completed: 0, badgeEligible: false })], isLoading: false });
    await open(); expect(screen.getByText('Waiting for a teammate to acknowledge')).toBeTruthy(); expect(screen.getByText('No completed contribution yet')).toBeTruthy();
  });
  test('it says who gets the badge and why anyone does not, with each person\'s own words', async () => {
    await open();
    expect(screen.getAllByText('Gets the badge').length).toBe(2); expect(screen.getByText('No completed contribution yet')).toBeTruthy(); expect(screen.getByText('Built auth and the Supabase schema')).toBeTruthy();
    expect(screen.getByText(/They can add their own words from the workspace/)).toBeTruthy();
  });
  test('a short sprint no longer blocks badges: verified work earns one however long the sprint ran', async () => {
    await open(sprintP({ sprintStartedAt: hoursAgo(48) })); expect(screen.getAllByText('Gets the badge').length).toBe(2); expect(screen.queryByText(/under a week/)).toBeNull();
  });
  test('what the team built can be written when shipping, and is sent with the note', async () => {
    await open(); await fireEvent.changeText(screen.getByLabelText('Live product link'), 'studymate.app');
    await fireEvent.changeText(screen.getByLabelText('What did you ship, and who is it for?'), 'StudyMate turns notes into quizzes.');
    await fireEvent.changeText(screen.getByLabelText('What the team actually built (optional)'), 'Auth, uploads and quizzes');
    await fireEvent.press(screen.getByText('Ship it'));
    await waitFor(() => expect(action('shipProject')).toHaveBeenCalledWith('p1', 'StudyMate turns notes into quizzes.', 'Auth, uploads and quizzes'));
  });
  test('with a live link and a note it ships: the link is saved first, then the project is shipped', async () => {
    await open(); await fireEvent.changeText(screen.getByLabelText('Live product link'), 'studymate.app');
    await fireEvent.changeText(screen.getByLabelText('What did you ship, and who is it for?'), 'StudyMate turns notes into quizzes.');
    await fireEvent.press(screen.getByText('Ship it'));
    await waitFor(() => expect(action('setProjectDemoUrl')).toHaveBeenCalledWith('p1', 'https://studymate.app')); await waitFor(() => expect(action('shipProject')).toHaveBeenCalledWith('p1', 'StudyMate turns notes into quizzes.', ''));
  });
  test('an invalid live link is refused with a reason and nothing is sent', async () => {
    await open(); await fireEvent.changeText(screen.getByLabelText('Live product link'), 'not a link'); await fireEvent.changeText(screen.getByLabelText('What did you ship, and who is it for?'), 'A note');
    await fireEvent.press(screen.getByText('Ship it')); expect(action('shipProject')).not.toHaveBeenCalled(); expect(action('setProjectDemoUrl')).not.toHaveBeenCalled();
  });
  test('a refusal from the server is shown plainly', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); action('shipProject').mockRejectedValueOnce(new Error('This project has already shipped'));
    await open(sprintP({ demoUrl: 'https://studymate.app' })); await fireEvent.changeText(screen.getByLabelText('What did you ship, and who is it for?'), 'A note'); await fireEvent.press(screen.getByText('Ship it'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Couldn’t ship', expect.stringContaining('already shipped'))); alert.mockRestore();
  });
  test('an older project (no sprint) needs just one link and shows no team preview', async () => {
    await open(project({ id: 'p9', name: 'Old', team, githubUrl: undefined, demoUrl: 'https://old.example.com', sprintStartedAt: undefined }));
    expect(screen.getByText('A live link or a code repository')).toBeTruthy(); expect(screen.queryByText('The team')).toBeNull(); expect(screen.queryByText('Gets the badge')).toBeNull();
  });
});

describe('the workspace after the sprint', () => {
  const route = (p: any) => { store().projects = [p]; require('expo-router').useLocalSearchParams = () => ({ id: p.id }); };
  const item = (id: string, title: string, done: boolean) => ({ id, title, done, target: 'Week 1', phase: 'Week 1' });
  const mostlyDone = (o: any = {}) => sprintP({ demoUrl: 'https://studymate.app', milestones: [item('1', 'A', true), item('2', 'B', true), item('3', 'C', true), item('4', 'D', false)], ...o });
  test('the founder is offered the launch once most of the checklist is done, and it opens the ship sheet', async () => {
    route(mostlyDone()); await renderWithQuery(<Workspace />);
    expect(screen.getByText('Ready to launch?')).toBeTruthy(); await fireEvent.press(screen.getByText('Ship the project')); expect(screen.getByText('Ship this project')).toBeTruthy();
  });
  test('not offered while the checklist is mostly undone, and never to a teammate', async () => {
    route(sprintP({ milestones: [item('1', 'A', true), item('2', 'B', false), item('3', 'C', false)] })); const a = await renderWithQuery(<Workspace />); expect(screen.queryByText('Ready to launch?')).toBeNull(); a.unmount();
  });
  test('a teammate never sees the launch card', async () => {
    store().me = person('me', 'Sam Lee'); route(mostlyDone()); await renderWithQuery(<Workspace />); expect(screen.queryByText('Ready to launch?')).toBeNull();
  });
  test('each person writes what they built in their own words, and it is saved', async () => {
    store().me = person('me', 'Sam Lee'); mockContribs.push({ id: 'c1', userId: 'me', projectId: 'p1', summary: '', checkinsCount: 2, updatesCount: 0, tasksDone: 0, shipped: false });
    route(mostlyDone()); await renderWithQuery(<Workspace />);
    expect(screen.getByText('What you built, for the showcase')).toBeTruthy(); expect(screen.getByLabelText('In your words').props.maxLength).toBe(160);
    await fireEvent.changeText(screen.getByLabelText('In your words'), 'Built the quiz screen'); await fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect(action('setContributionSummary')).toHaveBeenCalledWith('p1', 'Built the quiz screen'));
  });
  test('once written it reads as a quote with an Edit button', async () => {
    store().me = person('me', 'Sam Lee'); mockContribs.push({ id: 'c1', userId: 'me', projectId: 'p1', summary: 'Built the quiz screen', checkinsCount: 2, updatesCount: 0, tasksDone: 0, shipped: false });
    route(mostlyDone()); await renderWithQuery(<Workspace />); expect(screen.getByText('Built the quiz screen')).toBeTruthy(); expect(screen.getByText('Edit')).toBeTruthy();
  });
  test('after shipping, someone who earned the badge is told so; someone who did not just sees that it shipped', async () => {
    store().me = person('me', 'Sam Lee'); mockBadges.push({ id: 'b1', userId: 'me', projectId: 'p1', projectName: 'StudyMate', kind: 'builder_30', awardedAt: hoursAgo(1) });
    route(mostlyDone({ shippedAt: hoursAgo(2) })); await renderWithQuery(<Workspace />); expect(screen.getByText(/You earned the Verified Builder badge/)).toBeTruthy();
  });
  test('…without a badge it simply says the project shipped', async () => {
    store().me = person('me', 'Sam Lee'); route(mostlyDone({ shippedAt: hoursAgo(2) })); await renderWithQuery(<Workspace />); expect(screen.getByText('This project shipped')).toBeTruthy(); expect(screen.queryByText(/You earned/)).toBeNull();
  });
});

describe('where it shows up afterwards', () => {
  test('the showcase lists each person as @handle with their own words, or what they finished, or their role', async () => {
    store().me = person('me', 'Sam Lee', { handle: 'sam' });
    mockContribs.push({ id: 'c1', userId: 'me', projectId: 'p1', summary: 'Built auth and the schema', checkinsCount: 3, updatesCount: 0, tasksDone: 0, shipped: true, joinedAt: hoursAgo(800) },
      { id: 'c2', userId: 'bob', projectId: 'p1', summary: '', checkinsCount: 2, updatesCount: 0, tasksDone: 0, shipped: true, joinedAt: hoursAgo(800) });
    const p = sprintP({ shippedAt: hoursAgo(5), milestones: [{ id: 'm1', title: 'Auth', done: true, target: '', assigneeId: 'bob' }] });
    await renderWithQuery(<ShippedCaseStudy project={p} />);
    expect(screen.getByText(/@sam/)).toBeTruthy(); expect(screen.getByText('“Built auth and the schema”')).toBeTruthy(); expect(screen.getByText(/in their words/)).toBeTruthy();
    expect(screen.getByText(/@bob/)).toBeTruthy(); expect(screen.getByText('Delivered Auth')).toBeTruthy(); expect(screen.getByText(/from the checklist/)).toBeTruthy();
  });
  test('the proof-of-work card counts verified badges once there is one', async () => {
    mockBadges.push({ id: 'b1', userId: 'bob', projectId: 'p1', projectName: 'StudyMate', kind: 'builder_30', awardedAt: hoursAgo(1) });
    await renderWithQuery(<ProofOfWorkCard user={person('bob', 'Bob Chen') as any} />); expect(screen.getByText('Verified badge')).toBeTruthy();
  });
  test('and shows no badge box before then', async () => {
    await renderWithQuery(<ProofOfWorkCard user={person('bob', 'Bob Chen') as any} />); expect(screen.queryByText(/Verified badge/)).toBeNull();
  });
  test('a profile shows the badge with its project, and how often they finish what they start', async () => {
    mockBadges.push({ id: 'b1', userId: 'bob', projectId: 'p1', projectName: 'StudyMate', kind: 'builder_30', awardedAt: hoursAgo(1) });
    mockContribs.push({ id: 'c1', userId: 'bob', projectName: 'StudyMate', roleTitle: 'Backend', joinedAt: hoursAgo(800), shipped: true, updatesCount: 1, tasksDone: 0, checkinsCount: 3 },
      { id: 'c2', userId: 'bob', projectName: 'Old', roleTitle: 'Backend', joinedAt: hoursAgo(1500), leftAt: hoursAgo(1400), shipped: false, updatesCount: 0, tasksDone: 0, checkinsCount: 0 });
    require('expo-router').useLocalSearchParams = () => ({ id: 'bob' });
    await renderWithQuery(<PublicProfile />);
    expect(screen.getByLabelText('Verified Builder, StudyMate')).toBeTruthy(); expect(screen.getByText(/Verified Builder · StudyMate/)).toBeTruthy(); expect(screen.getByText(/Finished 50% of the projects they started/)).toBeTruthy();
  });
  test('someone with no badge and no history shows neither', async () => {
    require('expo-router').useLocalSearchParams = () => ({ id: 'bob' }); await renderWithQuery(<PublicProfile />); expect(screen.queryByText(/Verified Builder/)).toBeNull(); expect(screen.queryByText(/Finished \d+%/)).toBeNull();
  });
});
