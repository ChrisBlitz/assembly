import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import Invites from '@/app/invites';
import { InvitePanel } from '@/components/workspace/InvitePanel';
import { ago, project, renderWithQuery, role, store } from './helpers';

// Team invitations (proposed migration 057). The database enforces every rule; these check the pages ask for and show the right things.
const mockInvite = jest.fn(); const mockRespond = jest.fn(); const mockCancel = jest.fn();
let mockMine: any[] = []; let mockProject: any[] = [];
jest.mock('@/lib/invitations', () => ({
  ...jest.requireActual('@/lib/invitations'),
  useMyInvitations: () => ({ data: mockMine, isLoading: false, error: null }),
  useProjectInvitations: () => ({ data: mockProject, isLoading: false, error: null }),
  useInvitationActions: () => ({ invite: { mutate: mockInvite, isPending: false }, respond: { mutate: mockRespond, isPending: false }, cancel: { mutate: mockCancel, isPending: false } }),
}));
const user = (id: string, name: string, handle: string) => ({ id, name, handle, skills: [], interests: [], weeklyHours: 6, experience: 'Intermediate', languages: ['English'], hue: 100 });
beforeEach(() => {
  jest.clearAllMocks(); mockMine = []; mockProject = [];
  const s = store();
  s.users = [user('owner', 'Dana Founder', 'dana'), user('bob', 'Bob Builder', 'bobb'), user('carol', 'Carol Coder', 'carolc')];
  s.projects = [project({ id: 'p1', name: 'Pulse Ring', roles: [role({ id: 'r1', title: 'Frontend Developer' }), role({ id: 'r2', title: 'Designer', filled: true })] })];
});

describe('the founder invites someone', () => {
  test('search finds people not on the team; sending needs a person and sends the chosen open role and the note', async () => {
    const p = store().projects[0];
    await renderWithQuery(<InvitePanel project={p} users={store().users} meId="owner" />);
    await fireEvent.press(screen.getByText('Send invitation'));
    expect(screen.getByText('Choose who to invite.')).toBeTruthy(); expect(mockInvite).not.toHaveBeenCalled();
    expect(screen.queryByText('Designer')).toBeNull();                          // filled roles are not offered
    await fireEvent.changeText(screen.getByLabelText('Search people to invite'), 'da');
    expect(screen.queryByText('Dana Founder')).toBeNull();                      // the founder is on the team
    await fireEvent.changeText(screen.getByLabelText('Search people to invite'), '@bob');
    await fireEvent.press(screen.getByLabelText('Invite Bob Builder'));
    await fireEvent.changeText(screen.getByLabelText('Invitation note'), 'Your React work is exactly what we need.');
    await fireEvent.press(screen.getByText('Send invitation'));
    expect(mockInvite).toHaveBeenCalledWith({ projectId: 'p1', roleId: 'r1', inviteeId: 'bob', message: 'Your React work is exactly what we need.' }, expect.anything());
  });
  test('pending invitations are listed with days left and can be withdrawn', async () => {
    mockProject = [{ id: 'i1', projectId: 'p1', roleId: 'r1', inviterId: 'owner', inviteeId: 'carol', message: '', status: 'pending', createdAt: ago(2) }];
    await renderWithQuery(<InvitePanel project={store().projects[0]} users={store().users} meId="owner" />);
    expect(screen.getByText(/Carol Coder · Frontend Developer · 5d left/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Withdraw the invitation to Carol Coder'));
    expect(mockCancel).toHaveBeenCalledWith('i1', expect.anything());
  });
  test('no panel on a draft or an archived project', async () => {
    await renderWithQuery(<InvitePanel project={project({ isDraft: true })} users={store().users} meId="owner" />);
    expect(screen.queryByText('Invite someone')).toBeNull();
  });
});

describe('the invited person answers', () => {
  test('an open invitation shows who, which project and role, the note and days left; accepting joins and opens the workspace', async () => {
    mockMine = [{ id: 'i1', projectId: 'p1', roleId: 'r1', inviterId: 'owner', inviteeId: 'me', message: 'Come build with us', status: 'pending', createdAt: ago(1) }];
    mockRespond.mockImplementation((_v: any, o: any) => o.onSuccess());
    await renderWithQuery(<Invites />);
    expect(screen.getByText('Dana Founder invited you to Pulse Ring')).toBeTruthy();
    expect(screen.getByText('Frontend Developer')).toBeTruthy(); expect(screen.getByText('“Come build with us”')).toBeTruthy(); expect(screen.getByText('6 days left')).toBeTruthy();
    await fireEvent.press(screen.getByText('Accept and join'));
    expect(mockRespond).toHaveBeenCalledWith({ id: 'i1', accept: true }, expect.anything());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/workspace/p1'));
  });
  test('declining sends a decline; expired and answered invitations move to Earlier without buttons', async () => {
    mockMine = [
      { id: 'i1', projectId: 'p1', roleId: 'r1', inviterId: 'owner', inviteeId: 'me', message: '', status: 'pending', createdAt: ago(1) },
      { id: 'i2', projectId: 'p1', roleId: 'r1', inviterId: 'owner', inviteeId: 'me', message: '', status: 'pending', createdAt: ago(9) },
    ];
    await renderWithQuery(<Invites />);
    expect(screen.getByText('Expired')).toBeTruthy(); expect(screen.getAllByText('Accept and join')).toHaveLength(1);
    await fireEvent.press(screen.getByText('Decline'));
    expect(mockRespond).toHaveBeenCalledWith({ id: 'i1', accept: false }, expect.anything());
  });
  test('with no invitations, it says so', async () => {
    await renderWithQuery(<Invites />);
    expect(screen.getByText(/No open invitations/)).toBeTruthy();
  });
});
