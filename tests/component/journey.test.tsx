import React from 'react';
import { Share } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Home from '@/app/(tabs)/index';
import Showcase from '@/app/showcase/[id]';
import { InboxScreen } from '@/components/InboxScreen';
import { DiscussionFeed } from '@/components/discussion/DiscussionFeed';
import { FilterSheet } from '@/components/FilterSheet';
import { HealthBadge } from '@/components/HealthBadge';
import { ProjectTimeline } from '@/components/ProjectTimeline';
import { CheckinHistorySheet } from '@/components/workspace/CheckinHistorySheet';
import { badgeReason } from '@/lib/ship';
import { ago, project, role, renderWithQuery, store } from './helpers';

jest.mock('@/lib/timeline', () => ({ ...jest.requireActual('@/lib/timeline'), useTimeline: jest.fn(() => ({ data: [], isLoading: false, error: null })) }));
jest.mock('@/lib/showcase', () => ({ ...jest.requireActual('@/lib/showcase'), useShowcase: jest.fn(() => ({ data: [], isLoading: false, error: null, refetch: jest.fn() })) }));
jest.mock('@/lib/discussion', () => ({
  ...jest.requireActual('@/lib/discussion'),
  useDiscussion: jest.fn(() => ({ data: [], isLoading: false, error: null, refetch: jest.fn() })),
  postToDiscussion: jest.fn(async () => {}), deletePost: jest.fn(async () => {}),
  useInvalidateDiscussion: () => jest.fn(async () => {}),
}));
jest.mock('@/lib/roadmapPlan', () => ({ ...jest.requireActual('@/lib/roadmapPlan'), useTasks: () => ({ data: [], isLoading: false }) }));
jest.mock('@/lib/sprint', () => ({ ...jest.requireActual('@/lib/sprint'), useCheckinHistory: jest.fn(() => ({ data: [], isLoading: false })), useReviewEvents: jest.fn(() => ({ data: [], isLoading: false })) }));

const person = (id: string, name: string, o: any = {}) => ({ id, name, handle: id, bio: '', headline: '', skills: ['React'], interests: [], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], hue: 10, onboarded: true, ...o });
const timeline = () => require('@/lib/timeline').useTimeline as jest.Mock;
const showcase = () => require('@/lib/showcase').useShowcase as jest.Mock;
const discussion = () => require('@/lib/discussion');

beforeEach(() => {
  jest.clearAllMocks();
  const s = store();
  s.me = person('me', 'Sam Lee'); s.users = [s.me, person('bob', 'Bob Chen'), person('maya', 'Maya Reyes')];
  s.projects = []; s.applications = [];
  require('expo-router').useLocalSearchParams = () => ({});
});

describe('Home', () => {
  test('shows applications waiting on you, recent activity from your projects, and seats with how well they match (no Demo Day banner)', async () => {
    const s = store();
    s.projects = [
      project({ id: 'mine', name: 'StudyMate', ownerId: 'me', team: [{ userId: 'me', role: 'Founder', joinedAt: ago(20) }] }),
      project({ id: 'other', name: 'Rover', ownerId: 'bob', roles: [role({ id: 'r9', title: 'Frontend Developer', skills: ['React'] })], techStack: ['React'] }),
      project({ id: 'done', name: 'Shipped One', ownerId: 'bob', shippedAt: ago(3) }),
    ];
    s.applications = [{ id: 'a1', projectId: 'mine', roleId: 'r1', applicantId: 'bob', status: 'pending', stage: 'applied', createdAt: ago(1), message: '' }];
    timeline().mockReturnValue({ data: [{ id: 'e1', projectId: 'mine', kind: 'member_joined', actorId: 'maya', detail: 'Frontend', createdAt: ago(1) }], isLoading: false });
    await renderWithQuery(<Home />);
    expect(screen.getByText('1 person wants to join your project')).toBeTruthy();
    expect(screen.getByText('Maya joined as Frontend')).toBeTruthy();
    expect(screen.getByText('Seats for you')).toBeTruthy(); expect(screen.getByText('Rover')).toBeTruthy(); expect(screen.getByLabelText(/^\d+% match with your profile$/)).toBeTruthy();
    expect(screen.queryByText(/Demo Day/)).toBeNull();
    expect(screen.getByLabelText(/^Health: Active/)).toBeTruthy();   // the sprint card says how the project is doing
  });
});

describe('Inbox', () => {
  test('the Messages filter shows only mentions, comments and replies', async () => {
    const n = require('@/lib/notifications');
    const items = [
      { id: 'n1', type: 'mention', actorId: 'bob', projectId: 'p1', detail: '@me can you look?', createdAt: ago(0.1) },
      { id: 'n2', type: 'application_received', actorId: 'bob', projectId: 'p1', createdAt: ago(0.2), readAt: ago(0.1) },
    ];
    n.useNotifications = () => ({ items, unread: 1, isLoading: false, error: null, refetch: jest.fn() });
    n.describe = (x: any) => ({ title: x.type === 'mention' ? 'Bob mentioned you in StudyMate' : 'Bob applied' });
    await renderWithQuery(<InboxScreen inTab />);
    expect(screen.getByText('Bob applied')).toBeTruthy(); expect(screen.getByText('Mention')).toBeTruthy();
    await fireEvent.press(screen.getByText('Messages'));
    expect(screen.getByText('Bob mentioned you in StudyMate')).toBeTruthy(); expect(screen.queryByText('Bob applied')).toBeNull();
  });
});

describe('team discussion', () => {
  test('typing @ suggests teammates; picking one completes the handle; sending posts it; mentions are highlighted', async () => {
    const send = jest.fn(async () => {});
    discussion().useDiscussion.mockReturnValue({ data: [{ id: 'm1', projectId: 'p1', authorId: 'bob', body: 'Thanks @me for the review', system: false, createdAt: ago(0.1) }], isLoading: false, error: null, refetch: jest.fn(), send, retry: jest.fn(), live: 'live' });
    const members = store().users;
    await renderWithQuery(<DiscussionFeed projectId="p1" members={members} meId="me" ownerId="me" />);
    expect(screen.getByText('@me')).toBeTruthy();   // highlighted as a mention
    await fireEvent.changeText(screen.getByLabelText('Message the team'), 'hey @ma');
    await fireEvent.press(screen.getByLabelText('Mention Maya Reyes'));
    expect(screen.getByLabelText('Message the team').props.value).toBe('hey @maya ');
    await fireEvent.changeText(screen.getByLabelText('Message the team'), 'hey @maya can you test the login?');
    await fireEvent.press(screen.getByLabelText('Send'));
    // Sent through the live feed (optimistic, idempotent; lib/discussion useDiscussion().send).
    await waitFor(() => expect(send).toHaveBeenCalledWith('hey @maya can you test the login?'));
  });
  test('an empty discussion invites the first message', async () => {
    discussion().useDiscussion.mockReturnValue({ data: [], isLoading: false, error: null, refetch: jest.fn(), send: jest.fn(), retry: jest.fn(), live: 'live' });
    await renderWithQuery(<DiscussionFeed projectId="p1" members={store().users} meId="me" ownerId="me" />);
    expect(screen.getByText('Start the conversation')).toBeTruthy();
  });
});

describe('project health and timeline', () => {
  test('health explains when a project is at risk', async () => {
    await render(<HealthBadge withReason project={project({ milestones: [{ id: 'm', title: 'A', done: false, target: '', targetOn: '2020-01-01' }] }) as any} />);
    expect(screen.getByLabelText('Health: At risk. 1 milestone overdue')).toBeTruthy();
  });
  test('a shipped project reads Shipped', async () => {
    await render(<HealthBadge project={project({ shippedAt: ago(1) }) as any} />); expect(screen.getByLabelText(/^Health: shipped/)).toBeTruthy(); expect(screen.getByText('Shipped')).toBeTruthy();
  });
  test('the timeline lists what happened, newest first, in plain sentences', async () => {
    timeline().mockReturnValue({ data: [
      { id: 'e2', projectId: 'p1', kind: 'milestone_done', detail: 'Auth & profiles', createdAt: ago(1) },
      { id: 'e1', projectId: 'p1', kind: 'created', actorId: 'bob', createdAt: ago(30) },
    ], isLoading: false });
    await renderWithQuery(<ProjectTimeline projectId="p1" users={store().users} />);
    expect(screen.getByText('Milestone done: Auth & profiles')).toBeTruthy(); expect(screen.getByText('Bob started the project')).toBeTruthy();
  });
});

describe('the showcase', () => {
  const shipped = () => project({ id: 'p1', name: 'StudyMate', ownerId: 'bob', shippedAt: ago(2), shippedNote: 'Quizzes from your notes', shippedBuilt: 'Auth, uploads and a quiz engine', mvpIn: 'Upload notes, get quizzes', demoUrl: 'https://studymate.app', githubUrl: 'https://github.com/a/b', techStack: ['React', 'Supabase'] });
  test('shows the goal, what was built, links, tech and each member\'s verified work', async () => {
    store().projects = [shipped()]; require('expo-router').useLocalSearchParams = () => ({ id: 'p1' });
    showcase().mockReturnValue({ data: [
      { userId: 'bob', role: 'Founder', isOwner: true, badge: true, milestones: ['Launch'], tasksDone: 3, accomplishments: [{ summary: 'Built the quiz engine', myPart: 'All the scoring', url: 'https://github.com/a/b/pull/1', evidence: 'github_pr', at: ago(5) }] },
      { userId: 'me', role: 'Frontend', isOwner: false, badge: false, milestones: [], tasksDone: 0, accomplishments: [] },
    ], isLoading: false, error: null, refetch: jest.fn() });
    await renderWithQuery(<Showcase />);
    expect(screen.getByText('Quizzes from your notes')).toBeTruthy(); expect(screen.getByText(/Version 1 set out to include: Upload notes/)).toBeTruthy();
    expect(screen.getByText('Auth, uploads and a quiz engine')).toBeTruthy(); expect(screen.getByLabelText('Open Live product')).toBeTruthy(); expect(screen.getByLabelText('Open Code')).toBeTruthy();
    expect(screen.getByText('Supabase')).toBeTruthy(); expect(screen.getByText('Built the quiz engine')).toBeTruthy(); expect(screen.getByText('Their part: All the scoring')).toBeTruthy(); expect(screen.getByText('Verified')).toBeTruthy();
    expect(screen.getByText('No acknowledged contributions recorded.')).toBeTruthy();
  });
  test('team members can share their work; the text includes their part and the links', async () => {
    store().projects = [shipped()]; require('expo-router').useLocalSearchParams = () => ({ id: 'p1' });
    showcase().mockReturnValue({ data: [{ userId: 'me', role: 'Frontend', isOwner: false, badge: true, milestones: [], tasksDone: 1, accomplishments: [{ summary: 'Built the upload screen', at: ago(3) }] }], isLoading: false, error: null, refetch: jest.fn() });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as any);
    await renderWithQuery(<Showcase />); await fireEvent.press(screen.getByText('Share my work on this'));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ message: expect.stringMatching(/My part \(Frontend\): Built the upload screen · Verified Builder[\s\S]*Live: https:\/\/studymate\.app/) }));
    share.mockRestore();
  });
  test('a project that has not shipped has no showcase yet', async () => {
    store().projects = [project({ id: 'p1' })]; require('expo-router').useLocalSearchParams = () => ({ id: 'p1' });
    await renderWithQuery(<Showcase />); expect(screen.getByText('Not shipped yet')).toBeTruthy();
  });
});

describe('Discover filters', () => {
  test('only the filters that matter: skills, remote, role, time and experience (tech goes in search)', async () => {
    await render(<FilterSheet visible onClose={() => {}} resultCount={3} countries={[{ name: 'India', count: 2 }]} techs={['React']} roles={['Frontend']} hasSkills />);
    for (const t of ['Needs my skills', 'Remote friendly', 'Role', 'Time each week', 'Experience']) expect(screen.getByText(t)).toBeTruthy();
    for (const t of ['Technology', 'Country', 'Stage', 'In my country', 'International applicants welcome']) expect(screen.queryByText(t)).toBeNull();
  });
});

describe('audit follow-ups', () => {
  const rec = (o: any = {}) => ({ id: 'c1', cycleStart: ago(4), kind: 'completed', summary: 'Built the API', proofUrl: 'https://github.com/team/app/pull/7', evidenceType: 'github_pr', myPart: 'Endpoints', reviewStatus: 'pending', updatedAt: ago(3), createdAt: ago(3), ...o });
  const review = (users: any[]) => ({ meId: 'me', ownerId: 'me', canReview: true, users });
  const ghReplies = (login: string) => { (globalThis as any).fetch = jest.fn(async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ user: { login } }) })); };
  afterEach(() => { (globalThis as any).fetch = jest.fn(async () => ({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) })); });
  test('a reviewer sees whether the linked pull request was opened by the contributor\'s GitHub account', async () => {
    require('@/lib/sprint').useCheckinHistory.mockReturnValue({ data: [rec()], isLoading: false }); ghReplies('bobchen');
    await renderWithQuery(<CheckinHistorySheet projectId="p1" userId="bob" name="Bob’s" visible onClose={() => {}} review={review([person('me', 'Sam Lee'), person('bob', 'Bob Chen', { github: 'github.com/bobchen' })]) as any} />);
    await waitFor(() => expect(screen.getByText(/authored by @bobchen, their linked account/)).toBeTruthy());
  });
  test('…and a clear warning when someone else authored it', async () => {
    require('@/lib/sprint').useCheckinHistory.mockReturnValue({ data: [rec()], isLoading: false }); ghReplies('mallory');
    await renderWithQuery(<CheckinHistorySheet projectId="p1" userId="bob" name="Bob’s" visible onClose={() => {}} review={review([person('me', 'Sam Lee'), person('bob', 'Bob Chen', { github: 'github.com/bobchen' })]) as any} />);
    await waitFor(() => expect(screen.getByText(/authored by @mallory, not their linked account/)).toBeTruthy());
  });
  test('no GitHub link (a Figma file, say) means no hint and no request', async () => {
    require('@/lib/sprint').useCheckinHistory.mockReturnValue({ data: [rec({ proofUrl: 'https://figma.com/file/x', evidenceType: 'figma' })], isLoading: false }); ghReplies('x');
    await renderWithQuery(<CheckinHistorySheet projectId="p1" userId="bob" name="Bob’s" visible onClose={() => {}} review={review([person('bob', 'Bob Chen')]) as any} />);
    expect(screen.queryByLabelText('GitHub author check')).toBeNull(); expect((globalThis as any).fetch).not.toHaveBeenCalled();
  });
  test('the showcase says who acknowledged each accomplishment', async () => {
    store().projects = [project({ id: 'p1', ownerId: 'bob', shippedAt: ago(2), techStack: [] })]; require('expo-router').useLocalSearchParams = () => ({ id: 'p1' });
    showcase().mockReturnValue({ data: [{ userId: 'me', role: 'Frontend', isOwner: false, badge: true, milestones: [], tasksDone: 0, accomplishments: [{ summary: 'Built the feed', at: ago(5), acknowledgedBy: 'bob', acknowledgedAt: ago(4) }] }], isLoading: false, error: null, refetch: jest.fn() });
    await renderWithQuery(<Showcase />); expect(screen.getByText(/Acknowledged by Bob Chen/)).toBeTruthy();
  });
  test('Home tells you which milestone to focus on, and says when it is overdue', async () => {
    store().projects = [project({ id: 'mine', name: 'StudyMate', ownerId: 'me', team: [{ userId: 'me', role: 'Founder', joinedAt: ago(20) }], sprintStartedAt: ago(20), roadmapStartedAt: ago(20),
      milestones: [{ id: 'm1', title: 'Core screens', done: false, target: '', position: 0, startWeek: 1, endWeek: 2, targetOn: '2020-01-01' }] })];
    await renderWithQuery(<Home />); expect(screen.getByText('Focus: Core screens · overdue')).toBeTruthy();
  });
  test('the badge reason explains the one-week minimum', () => {
    expect(badgeReason({ badgeEligible: false, checkins: 1, missedStreak: 0, completed: 1, acknowledged: 1, daysOnTeam: 3 }, false)).toBe('On the team under a week');
  });
});
