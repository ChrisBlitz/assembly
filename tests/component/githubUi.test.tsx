// GitHub is three separate capabilities, each shown only when it can really work:
//   connect = the GitHub sign-in provider is on;  verify = the github-verify function is deployed;  sync = the github-activity function is deployed.
// None implies another, so every combination is tested.
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { GithubConnect } from '@/components/GithubConnect';
import { HomeDesktop } from '@/components/HomeWeb.web';
import { RecordCard } from '@/components/workspace/CheckinHistorySheet';
import { PulseCheckTable } from '@/components/workspace/PulseCheckTable';
import { toast } from '@/lib/toast';
import { project, role, store, renderWithQuery } from './helpers';

const caps = { connect: false, verify: false, sync: false };
const mockGithubOn = jest.fn((cap: 'connect' | 'verify' | 'sync') => caps[cap]);
const setCaps = (c: Partial<typeof caps>) => Object.assign(caps, { connect: false, verify: false, sync: false }, c);
const mockAccount = jest.fn(() => ({ data: null, isLoading: false }));
const mockVerify = jest.fn(async () => null);
const mockConnect = jest.fn(async () => null);
const mockSync = jest.fn(async () => ({ synced: 1 }));
jest.mock('@/lib/authProviders', () => ({ ...jest.requireActual('@/lib/authProviders'), useGithubCapability: (cap: 'connect' | 'verify' | 'sync') => mockGithubOn(cap) }));
jest.mock('@/lib/sprint', () => ({ ...jest.requireActual('@/lib/sprint'), useReviewEvents: jest.fn(() => ({ data: [], isLoading: false })), useCheckinHistory: jest.fn(() => ({ data: [], isLoading: false })) }));
jest.mock('@/lib/githubAuth', () => ({
  ...jest.requireActual('@/lib/githubAuth'),
  useGithubAccount: () => mockAccount(),
  useRefreshGithubAccount: () => jest.fn(),
  useProjectGithub: () => ({ data: new Map([['bob', { userId: 'bob', login: 'bobchen', verifiedContributions: 0, prsMerged: 0, commits: 0 }]]), refetch: jest.fn() }),
  verifyOnGithub: (...a: unknown[]) => (mockVerify as any)(...a),
  connectGithub: (...a: unknown[]) => (mockConnect as any)(...a),
  syncGithubActivity: (...a: unknown[]) => (mockSync as any)(...a),
}));

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const record = { id: 'c1', cycleStart: hoursAgo(100), kind: 'completed', summary: 'Built the quiz API', proofUrl: 'https://github.com/a/b/pull/9', evidenceType: 'github_pr', myPart: 'I wrote the endpoints', reviewStatus: 'pending', updatedAt: hoursAgo(90), createdAt: hoursAgo(95) } as any;
const review = { meId: 'me', ownerId: 'me', canReview: false, users: [] } as any;


const person = (id: string, name: string) => ({ id, name, handle: id, bio: '', headline: '', skills: ['React'], interests: ['Education'], weeklyHours: 12, experience: 'Intermediate', languages: ['English'], timezone: 'UTC', pastProjects: [] });
const renderHome = async () => {
  const s = store(); s.me = person('me', 'Sam Lee'); s.users = [s.me]; s.applications = [];
  const p = project({ id: 'q', name: 'Quill', roles: [role({ id: 'r1' })], team: [] }); s.projects = [p];
  await renderWithQuery(<HomeDesktop me={s.me} current={null} seats={[]} seatTotal={0} mine={[]} />);
};

beforeEach(() => { jest.clearAllMocks(); setCaps({}); mockAccount.mockReturnValue({ data: null, isLoading: false }); });

describe('GitHub is switched off for the project', () => {
  test('there is no "Connect with GitHub" button, and nothing can start a GitHub sign-in', async () => {
    await render(<GithubConnect userId="me" />);
    expect(screen.queryByText('Connect with GitHub')).toBeNull(); expect(screen.queryByText('Connect GitHub')).toBeNull(); expect(screen.queryByLabelText('GitHub not connected')).toBeNull();
    expect(mockConnect).not.toHaveBeenCalled();
  });
  test('a person who already connected still sees their panel and can disconnect', async () => {
    mockAccount.mockReturnValue({ data: { login: 'bobchen' }, isLoading: false } as any);
    await render(<GithubConnect userId="me" />);
    expect(screen.getByText('@bobchen')).toBeTruthy(); expect(screen.getByText('Disconnect')).toBeTruthy();
  });
  test('"Check on GitHub" is not offered, so nothing is requested', async () => {
    await renderWithQuery(<RecordCard projectId="p1" contributorId="me" r={record} review={review} />);
    expect(screen.queryByText('Check on GitHub')).toBeNull(); expect(screen.queryByLabelText('Check this link on GitHub')).toBeNull();
    expect(mockVerify).not.toHaveBeenCalled();
  });
  test('the Home checklist does not send people to a GitHub step that cannot work', async () => {
    await renderHome();
    expect(screen.getByText('Join a project')).toBeTruthy(); expect(screen.queryByText('Connect GitHub')).toBeNull();
  });
  test('"Sync PRs and commits from GitHub" is not offered, even when a teammate has a GitHub account', async () => {
    const rows = [{ userId: 'bob', name: 'Bob', isOwner: false, health: 'active' }] as any;
    await renderWithQuery(<PulseCheckTable projectId="p1" rows={rows} started users={[]} meId="me" isOwner={false} />);
    expect(screen.queryByText('Sync PRs and commits from GitHub')).toBeNull(); expect(mockSync).not.toHaveBeenCalled();
  });
});

describe('GitHub is switched on', () => {
  beforeEach(() => setCaps({ connect: true, verify: true, sync: true }));
  test('the connect button is there and starts the GitHub sign-in', async () => {
    await render(<GithubConnect userId="me" />);
    await fireEvent.press(screen.getByText('Connect with GitHub'));
    await waitFor(() => expect(mockConnect).toHaveBeenCalledTimes(1));
  });
  test('the Home checklist lists the optional GitHub step', async () => {
    await renderHome();
    expect(screen.getByText('Connect GitHub')).toBeTruthy();
  });
  test('"Check on GitHub" is offered and asks the server', async () => {
    await renderWithQuery(<RecordCard projectId="p1" contributorId="me" r={record} review={review} />);
    await fireEvent.press(screen.getByText('Check on GitHub'));
    await waitFor(() => expect(mockVerify).toHaveBeenCalledWith({ checkinId: 'c1' }));
  });
  test('"Sync PRs and commits from GitHub" is offered', async () => {
    const rows = [{ userId: 'bob', name: 'Bob', isOwner: false, health: 'active' }] as any;
    await renderWithQuery(<PulseCheckTable projectId="p1" rows={rows} started users={[]} meId="me" isOwner={false} />);
    expect(screen.getByText('Sync PRs and commits from GitHub')).toBeTruthy();
  });
});

describe('every combination of the three capabilities', () => {
  const combos = [false, true].flatMap((connect) => [false, true].flatMap((verify) => [false, true].map((sync) => ({ connect, verify, sync }))));
  const rows = [{ userId: 'bob', name: 'Bob', isOwner: false, health: 'active' }] as any;
  test.each(combos)('connect=$connect verify=$verify sync=$sync: "Connect with GitHub" follows connect alone', async (c) => {
    setCaps(c); await render(<GithubConnect userId="me" />);
    expect(!!screen.queryByText('Connect with GitHub')).toBe(c.connect);
  });
  test.each(combos)('connect=$connect verify=$verify sync=$sync: "Check on GitHub" follows verify alone', async (c) => {
    setCaps(c); await renderWithQuery(<RecordCard projectId="p1" contributorId="me" r={record} review={review} />);
    expect(!!screen.queryByText('Check on GitHub')).toBe(c.verify);
  });
  test.each(combos)('connect=$connect verify=$verify sync=$sync: "Sync PRs and commits" follows sync alone', async (c) => {
    setCaps(c); await renderWithQuery(<PulseCheckTable projectId="p1" rows={rows} started users={[]} meId="me" isOwner={false} />);
    expect(!!screen.queryByText('Sync PRs and commits from GitHub')).toBe(c.sync);
  });
  test.each([[true, false], [true, true], [false, true]] as const)('the connect panel only promises checking when verify is on (connect=%s verify=%s)', async (connect, verify) => {
    setCaps({ connect, verify });
    await render(<GithubConnect userId="me" />);
    if (!connect) { expect(screen.queryByText(/GitHub/)).toBeNull(); return; }
    expect(!!screen.queryByText(/Checking pull requests against GitHub is not available yet/)).toBe(!verify);
    expect(!!screen.queryByText(/count as verified work/)).toBe(verify);
  });
  test('verify can be on while sign-in is off: the check is offered and asks the server, with no connect button', async () => {
    setCaps({ verify: true });
    await render(<GithubConnect userId="me" />); expect(screen.queryByText('Connect with GitHub')).toBeNull();
    await renderWithQuery(<RecordCard projectId="p1" contributorId="me" r={record} review={review} />);
    await fireEvent.press(screen.getByText('Check on GitHub')); await waitFor(() => expect(mockVerify).toHaveBeenCalledWith({ checkinId: 'c1' }));
  });
  test('sign-in can be on while verify and sync are off: connecting is offered, but no check or sync request can be made', async () => {
    setCaps({ connect: true });
    await render(<GithubConnect userId="me" />); expect(screen.getByText('Connect with GitHub')).toBeTruthy();
    await renderWithQuery(<RecordCard projectId="p1" contributorId="me" r={record} review={review} />);
    expect(screen.queryByText('Check on GitHub')).toBeNull(); expect(mockVerify).not.toHaveBeenCalled(); expect(mockSync).not.toHaveBeenCalled();
  });
});

describe('the plain GitHub link (no sign-in, no server) is unchanged', () => {
  test('saving a username says "link saved", never "connected"', async () => {
    const show = jest.spyOn(toast, 'show').mockImplementation(() => {});
    const GithubSync = require('@/app/github-sync').default;
    store().me = { id: 'me', name: 'Sam Lee', handle: 'sam', skills: [], interests: [], languages: [], github: undefined };
    const { actions } = require('@/lib/store'); (actions.updateMe as jest.Mock).mockResolvedValue(undefined);
    await renderWithQuery(<GithubSync />);
    await fireEvent.changeText(screen.getByLabelText(/GitHub username/), 'samlee');
    await fireEvent.press(screen.getByText('Save GitHub link'));
    await waitFor(() => expect(show).toHaveBeenCalledWith(expect.objectContaining({ title: 'GitHub link saved' })));
    expect(show).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'GitHub connected' }));
    expect(screen.queryByText('Import your repositories')).toBeNull(); expect(screen.queryByText('Get better project matches')).toBeNull();
  });
});
