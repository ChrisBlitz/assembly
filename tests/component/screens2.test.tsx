import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import Profile from '@/app/(tabs)/profile';
import PublicProfile from '@/app/u/[id]';
import Notifications from '@/app/notifications';
import MyProjects from '@/app/(tabs)/applications';
import Shipped from '@/app/shipped';
import Requests from '@/app/requests';
import { ago, project, role, store, renderWithQuery } from './helpers';

const setParams = (p: any) => { require('expo-router').useLocalSearchParams = () => p; };
const person = (o: any = {}) => ({ id: 'u2', name: 'Priya Nair', handle: 'priya', headline: 'Embedded engineer', bio: 'I build boards.', skills: ['C++', 'Arduino'], interests: ['Embedded'], weeklyHours: 10, experience: 'Advanced', languages: ['English'], country: 'India', timezone: 'Asia/Kolkata', hue: 40, onboarded: true, ...o });

beforeEach(() => {
  jest.clearAllMocks();
  const s = store();
  s.me = person({ id: 'me', name: 'Sam Lee', skills: [], interests: [], bio: '', headline: '', country: undefined, timezone: undefined, hue: 100 });
  s.users = [s.me, person()]; s.projects = []; s.applications = [];
});

// ───────── Profile (own) ─────────
describe('profile screen', () => {
  test('an empty profile still renders, and every empty section tells the person what to do next', async () => {
    await renderWithQuery(<Profile />);
    expect(screen.getByText('Sam Lee')).toBeTruthy(); expect(screen.getByText('Ship something to feature it here')).toBeTruthy(); expect(screen.getByText('Add your skills')).toBeTruthy();
    expect(screen.getByText('Track record')).toBeTruthy(); expect(screen.getByText('Demo Day')).toBeTruthy();
    await fireEvent.press(screen.getByText('Edit Profile')); expect(router.push).toHaveBeenCalledWith('/edit-profile');
  });
  test('a full profile shows skills, interests, availability and location', async () => {
    store().me = person({ id: 'me', name: 'Sam Lee', bio: 'x'.repeat(300), github: 'github.com/sam' }); store().users = [store().me];
    await renderWithQuery(<Profile />);
    expect(screen.getAllByText('C++').length).toBeGreaterThan(0); expect(screen.getByText('Embedded')).toBeTruthy(); expect(screen.getByText(/10 hrs\/week/)).toBeTruthy(); expect(screen.getAllByText(/India/).length).toBeGreaterThan(0);
  });
  test('survives absurd content: a 5,000-character bio and a 300-character name', async () => {
    store().me = person({ id: 'me', name: 'N'.repeat(300), bio: 'b'.repeat(5000) }); await renderWithQuery(<Profile />); expect(screen.getByText('N'.repeat(300))).toBeTruthy();
  });
});

// ───────── Public profile ─────────
describe('public profile screen', () => {
  test('an unknown person shows a friendly "not found"', async () => { setParams({ id: 'nobody' }); await renderWithQuery(<PublicProfile />); expect(screen.getByText('Profile not found')).toBeTruthy(); });
  test('someone with no shipped work: zero stats, an honest empty state, and a share button (there are no direct messages)', async () => {
    setParams({ id: 'u2' }); await renderWithQuery(<PublicProfile />);
    expect(screen.getByText('Priya Nair')).toBeTruthy(); expect(screen.getByText('Nothing shipped yet')).toBeTruthy(); expect(screen.queryByText('Message Priya')).toBeNull(); expect(screen.getByLabelText('Share portfolio')).toBeTruthy();
    for (const l of ['Shipped', 'Verified', 'Confirmed', 'Vouches']) expect(screen.getByText(l)).toBeTruthy();
    expect(screen.getByText(/Recorded from real team activity/)).toBeTruthy();
  });
  test('you can view your own public profile', async () => {
    setParams({ id: 'me' }); await renderWithQuery(<PublicProfile />); expect(screen.getByText('Sam Lee')).toBeTruthy(); expect(screen.queryByText(/^Message /)).toBeNull();
  });
  test('self-reported past work is labelled as not verified', async () => {
    store().users = [store().me, person({ pastProjects: [{ id: 'pp', name: 'Old Robot', role: 'Builder', year: '2024', summary: 's', tech: ['C'] }] })];
    setParams({ id: 'u2' }); await renderWithQuery(<PublicProfile />);
    expect(screen.getByText('Old Robot')).toBeTruthy(); expect(screen.getByText(/Self-reported · not verified/)).toBeTruthy(); expect(screen.getByText(/not verified by Assembly/)).toBeTruthy();
  });
});

// ───────── Notifications (loading, empty, error) ─────────
describe('notifications screen', () => {
  const setHook = (v: any) => { require('@/lib/notifications').useNotifications = () => ({ items: [], unread: 0, isLoading: false, error: null, refetch: jest.fn(), ...v }); };
  test('empty → a clear empty state', async () => { setHook({}); await renderWithQuery(<Notifications />); expect(screen.queryByText('Retry')).toBeNull(); expect(screen.getByText(/caught up|No notifications|nothing/i)).toBeTruthy(); });
  test('a failed load shows an error with Retry that reloads', async () => {
    const refetch = jest.fn(); setHook({ error: new Error('Network request failed'), refetch });
    await renderWithQuery(<Notifications />); expect(screen.getByText(/reach the server/i)).toBeTruthy(); await fireEvent.press(screen.getByText('Retry')); expect(refetch).toHaveBeenCalled();
  });
  test('loading shows skeletons, not an empty state', async () => { setHook({ isLoading: true }); await renderWithQuery(<Notifications />); expect(screen.queryByText(/caught up|No notifications/i)).toBeNull(); });
});
// ───────── My projects ─────────
describe('my projects screen', () => {
  test('nothing created: invites the first project; nothing joined: explains how to join', async () => {
    await renderWithQuery(<MyProjects />); expect(screen.getByText('No projects yet')).toBeTruthy(); expect(screen.getByText(/You don’t need to be an expert/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Joined')); expect(screen.getByText('You haven’t joined a team yet')).toBeTruthy(); expect(screen.getByText('Find a project')).toBeTruthy();
  });
  test('pending applications are counted in the joined empty state, linking to Applications', async () => {
    store().applications = [{ id: 'a', projectId: 'p', roleId: 'r', applicantId: 'me', status: 'pending', stage: 'applied', createdAt: ago(1), message: '' }];
    await renderWithQuery(<MyProjects />); await fireEvent.press(screen.getByText('Joined'));
    expect(screen.getByText('1 application waiting for a reply')).toBeTruthy(); await fireEvent.press(screen.getByText('See my applications')); expect(router.push).toHaveBeenCalledWith('/requests');
  });
});

// ───────── Demo Day ─────────
describe('Demo Day screen', () => {
  const shipped = (id: string, o: any = {}) => project({ id, name: `Shipped ${id}`, shippedAt: ago(3), shippedNote: `We built ${id}`, ownerId: 'o' + id, team: [{ userId: 'o' + id, role: 'Founder', joinedAt: ago(40) }], ...o });
  test('nothing shipped yet → an honest empty state', async () => { await renderWithQuery(<Shipped />); expect(screen.getByText('Demo Day')).toBeTruthy(); expect(screen.getByText('Nothing shipped yet')).toBeTruthy(); expect(screen.queryByLabelText('Search shipped projects')).toBeNull(); });
  test('only shipped projects appear; search and category filters narrow them; no match offers to clear', async () => {
    store().projects = [shipped('rover', { name: 'Rover', category: 'Developer Tools', techStack: ['ROS 2'] }), shipped('chat', { name: 'Chatty', category: 'Software', techStack: ['React'] }), project({ id: 'wip', name: 'Work In Progress' })];
    await renderWithQuery(<Shipped />);
    expect(screen.getByText('Rover')).toBeTruthy(); expect(screen.getByText('Chatty')).toBeTruthy(); expect(screen.queryByText('Work In Progress')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Search shipped projects'), 'ros'); await waitFor(() => expect(screen.queryByText('Chatty')).toBeNull()); expect(screen.getByText('Rover')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Search shipped projects'), 'zzzz'); await waitFor(() => expect(screen.getByText('No shipped projects match')).toBeTruthy());
    await fireEvent.press(screen.getByText('Clear filters')); await waitFor(() => expect(screen.getByText('Chatty')).toBeTruthy());
  });
  test('the action on each card says what it opens (video, live demo, repository)', async () => {
    store().projects = [shipped('a', { demoVideoUrl: 'https://youtu.be/x' }), shipped('b', { demoUrl: 'https://x.dev' }), shipped('c', { githubUrl: 'https://github.com/a/b' })];
    await renderWithQuery(<Shipped />); expect(screen.getByText('Watch demo')).toBeTruthy(); expect(screen.getByText('Try it')).toBeTruthy(); expect(screen.getByText('Repository')).toBeTruthy();
  });
});

// ───────── Applications list (pipeline stages) ─────────
describe('applications screen', () => {
  const app = (id: string, o: any = {}) => ({ id, projectId: 'p1', roleId: 'r1', applicantId: 'u2', status: 'pending', stage: 'applied', createdAt: ago(1), message: 'hi', highlightedSkills: [], highlightedWork: [], ...o });
  test('owners see every stage, can filter by it, and see a proposed intro chat', async () => {
    store().projects = [project({ id: 'p1', ownerId: 'me', roles: [role({ id: 'r1' })] })];
    store().applications = [app('a1'), app('a2', { stage: 'reviewing' }), app('a3', { stage: 'interviewing', interviewAt: new Date(Date.now() + 86400000).toISOString() }), app('a4', { status: 'accepted' }), app('a5', { status: 'declined' })];
    await renderWithQuery(<Requests />);
    for (const f of ['All', 'Applied', 'Reviewing', 'Interviewing', 'Accepted', 'Declined']) expect(screen.getAllByText(f).length).toBeGreaterThan(0);
    expect(screen.getByText(/Intro chat ·/)).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Reviewing')[0]); await waitFor(() => expect(screen.getAllByText('Priya Nair').length).toBe(1));
  });
  test('with nothing yet: a clear empty state; applicants can withdraw only pending applications', async () => {
    await renderWithQuery(<Requests />); expect(screen.getByText('No applications')).toBeTruthy();
    store().projects = [project({ id: 'p1', ownerId: 'owner' })]; store().applications = [app('mine1', { applicantId: 'me' }), app('mine2', { applicantId: 'me', status: 'accepted' })];
    await renderWithQuery(<Requests />); expect(screen.getAllByText('Withdraw').length).toBe(1);
  });
});
