import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import ProjectDetail from '@/app/project/[id]';
import { ago, project, role, store, renderWithQuery } from './helpers';

const user = (id: string, o: any = {}) => ({ id, name: id === 'owner' ? 'Olive Owner' : `User ${id}`, handle: id, bio: '', headline: '', skills: ['Node.js'], interests: ['Embedded'], weeklyHours: 10, experience: 'Intermediate', languages: ['English'], timezone: 'America/Chicago', hue: 10, onboarded: true, ...o });
const open = (p: any) => { store().projects = [p]; require('expo-router').useLocalSearchParams = () => ({ id: p.id }); };

beforeEach(() => {
  jest.clearAllMocks();
  const s = store();
  s.me = user('me', { name: 'Sam Lee', skills: ['React', 'TypeScript'], interests: ['Embedded'] });
  s.users = [s.me, user('owner')]; s.applications = [];
});

describe('project page', () => {
  test('a visitor sees the pitch, the open roles, how they would fit, and the project\'s health — and can apply', async () => {
    open(project({ roles: [role({ id: 'r1', title: 'Frontend Developer', skills: ['React'] })], description: 'Open source wearable firmware.' }));
    await renderWithQuery(<ProjectDetail />);
    expect(screen.getAllByText('Pulse Ring').length).toBeGreaterThan(0); expect(screen.getByText('Roles Needed')).toBeTruthy(); expect(screen.getByText('Frontend Developer')).toBeTruthy();
    expect(screen.getByText('How you’d fit')).toBeTruthy(); await waitFor(() => expect(screen.getByText(/Actively being built|Just started|Slowing down|Quiet/)).toBeTruthy());
    await fireEvent.press(screen.getByText('Apply')); expect(router.push).toHaveBeenCalledWith('/apply/p1?role=r1');
  });
  test('the plan is shown: what is in V1, what is out of scope, when the sprint ends, and the Figma and Discord links', async () => {
    const end = new Date(Date.now() + 10 * 86_400_000); const iso = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    open(project({ mvpIn: 'Upload notes, get a quiz', mvpOut: 'Mobile app and payments', sprintEndsOn: iso, figmaUrl: 'https://figma.com/file/abc', discordUrl: 'https://discord.gg/xyz' }));
    await renderWithQuery(<ProjectDetail />);
    expect(screen.getByText('The plan')).toBeTruthy(); expect(screen.getByText('Upload notes, get a quiz')).toBeTruthy(); expect(screen.getByText('Mobile app and payments')).toBeTruthy();
    expect(screen.getByText(/day sprint · starts when the team is ready/)).toBeTruthy(); expect(screen.queryByText(/days left/)).toBeNull();   // only a proposal while recruiting: no countdown
    expect(screen.getByText('figma.com/file/abc')).toBeTruthy(); expect(screen.getByText('discord.gg/xyz')).toBeTruthy();
  });
  test('once the sprint has started the plan shows the real end date and the days left', async () => {
    const end = new Date(Date.now() + 10 * 86_400_000); const iso = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    open(project({ mvpIn: 'Upload notes', mvpOut: 'Payments', sprintEndsOn: iso, sprintStartedAt: new Date(Date.now() - 5 * 86_400_000).toISOString() }));
    await renderWithQuery(<ProjectDetail />); expect(screen.getByText(/10 days left/)).toBeTruthy();
  });
  test('an older project without a plan shows no empty plan card', async () => {
    open(project({ mvpIn: '', mvpOut: '' })); await renderWithQuery(<ProjectDetail />); expect(screen.queryByText('The plan')).toBeNull();
  });
  test('closed recruitment: no Apply button and a clear reason', async () => {
    open(project({ recruiting: false })); await renderWithQuery(<ProjectDetail />);
    expect(screen.getByText('Recruitment is closed for now.')).toBeTruthy(); expect(screen.queryByText('Apply')).toBeNull(); expect(screen.queryByText('How you’d fit')).toBeNull();
  });
  test('a dormant project says so and is not open to applications', async () => {
    open(project({ lifecycle: 'dormant' })); await renderWithQuery(<ProjectDetail />);
    expect(screen.getByText(/dormant and isn’t taking applications/i)).toBeTruthy(); expect(screen.queryByText('Apply')).toBeNull();
  });
  test('a full project (every role filled) shows no open roles', async () => {
    open(project({ roles: [role({ filled: true })] })); await renderWithQuery(<ProjectDetail />); expect(screen.getByText('No open roles right now.')).toBeTruthy(); expect(screen.queryByText('Apply')).toBeNull();
  });
  test('someone who already applied sees their status instead of an Apply button', async () => {
    store().applications = [{ id: 'a1', projectId: 'p1', roleId: 'r1', applicantId: 'me', status: 'pending', stage: 'applied', createdAt: ago(1), message: '' }];
    open(project({ roles: [role({ id: 'r1' })] })); await renderWithQuery(<ProjectDetail />); expect(screen.queryByText('Apply')).toBeNull();
  });
  test('team members don\'t see "How you\'d fit" or an Apply button, and can open the workspace', async () => {
    open(project({ team: [{ userId: 'owner', role: 'Founder', joinedAt: ago(30) }, { userId: 'me', role: 'Dev', joinedAt: ago(5) }] }));
    await renderWithQuery(<ProjectDetail />);
    expect(screen.queryByText('How you’d fit')).toBeNull(); expect(screen.queryByText('Apply')).toBeNull(); expect(screen.getByText('Open Workspace')).toBeTruthy(); expect(screen.queryByText(/^(Tasks|Files|Team Chat)$/)).toBeNull();
    await fireEvent.press(screen.getByText('Open Workspace')); expect(router.push).toHaveBeenCalledWith('/workspace/p1');
  });
  test('the owner never sees an Apply button on their own project', async () => {
    open(project({ ownerId: 'me', team: [{ userId: 'me', role: 'Founder', joinedAt: ago(30) }] })); await renderWithQuery(<ProjectDetail />); expect(screen.queryByText('Apply')).toBeNull();
  });
  test('a shipped project shows its launch note and how it was built, and has no health card', async () => {
    open(project({ shippedAt: ago(4), shippedNote: 'We launched the ring!', githubUrl: 'https://github.com/a/b', milestones: [{ id: 'm1', title: 'Prototype', done: true, target: '' }] }));
    await renderWithQuery(<ProjectDetail />);
    expect(screen.getByText(/We launched the ring!/)).toBeTruthy(); expect(screen.getByText('How it was built')).toBeTruthy(); expect(screen.queryByText('Actively being built')).toBeNull();
  });
  test('a project that does not exist (deleted, or a bad link) does not crash', async () => {
    store().projects = []; require('expo-router').useLocalSearchParams = () => ({ id: 'ghost' });
    await expect(renderWithQuery(<ProjectDetail />)).resolves.toBeDefined();
  });
  test('survives hostile content: a 300-character name and a 10,000-character description', async () => {
    open(project({ name: 'N'.repeat(300), description: 'd'.repeat(10000), tagline: 't'.repeat(500) })); await renderWithQuery(<ProjectDetail />); expect(screen.getAllByText('N'.repeat(300)).length).toBeGreaterThan(0);
  });
});
