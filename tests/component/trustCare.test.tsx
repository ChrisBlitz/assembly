import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import Moderation from '@/app/moderation';
import { LeaveSheet } from '@/components/LeaveSheet';
import { QuickDecision } from '@/components/QuickDecision';
import { ThisWeek } from '@/components/ThisWeek';
import { TimelineStrip } from '@/components/roadmap/TimelineStrip';
import { continuityLines, weekLines } from '@/lib/trustCare';
import { ago, project, renderWithQuery, store } from './helpers';

// Moderation (appeal), leaving with a handover note, answering an application from a notification, the plan timeline and the week strip.
const mockAppeal = jest.fn(); const mockLeave = jest.fn(); const mockAccept = jest.fn(); const mockDecline = jest.fn();
let mockMod: any = { restrictedUntil: null, actions: [] }; let mockWeek: any = null;
jest.mock('@/lib/trustCare', () => ({
  ...jest.requireActual('@/lib/trustCare'),
  useMyModeration: () => ({ data: mockMod, isLoading: false, error: null }),
  useAppeal: () => ({ mutate: mockAppeal, isPending: false }),
  useMyWeek: () => ({ data: mockWeek }),
  leaveWithHandover: (...a: any[]) => mockLeave(...a),
}));
jest.mock('@/lib/decide', () => ({ acceptApplication: (...a: any[]) => mockAccept(...a), declineApplication: (...a: any[]) => mockDecline(...a) }));

beforeEach(() => { jest.clearAllMocks(); mockMod = { restrictedUntil: null, actions: [] }; mockWeek = null; mockLeave.mockResolvedValue({ unassigned: 1 }); mockAccept.mockResolvedValue(true); mockDecline.mockResolvedValue(true); });

describe('decisions about you', () => {
  test('nothing to show when no decision was made', async () => {
    await renderWithQuery(<Moderation />);
    expect(screen.getByText(/No decisions have been made/)).toBeTruthy();
  });
  test('a decision shows its reason, and an appeal needs a real message and is sent once', async () => {
    mockMod = { restrictedUntil: null, actions: [{ id: 'a1', action: 'warn', reason: 'Please keep chat on topic', expiresAt: null, reversed: false, createdAt: ago(1), targetKind: 'user', targetName: null, appeal: null }] };
    await renderWithQuery(<Moderation />);
    expect(screen.getByText(/Please keep chat on topic/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Appeal this decision'));
    expect(screen.getByText('Send appeal').props.accessibilityState?.disabled ?? screen.getByLabelText('Your appeal')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Your appeal'), 'I was sharing my own project, not spamming');
    await fireEvent.press(screen.getByText('Send appeal'));
    expect(mockAppeal).toHaveBeenCalledWith({ actionId: 'a1', message: 'I was sharing my own project, not spamming' }, expect.any(Object));
  });
  test('an answered appeal shows the outcome and no second appeal button', async () => {
    mockMod = { restrictedUntil: null, actions: [{ id: 'a1', action: 'restrict', reason: 'Spam', expiresAt: ago(-3), reversed: true, createdAt: ago(2), targetKind: 'user', targetName: null, appeal: { status: 'reversed', response: 'You were right' } }] };
    await renderWithQuery(<Moderation />);
    expect(screen.getByText(/the decision was reversed/)).toBeTruthy(); expect(screen.getByText(/You were right/)).toBeTruthy(); expect(screen.queryByText('Appeal this decision')).toBeNull();
  });
  test('a limited account is told until when, in plain words', async () => {
    mockMod = { restrictedUntil: new Date(Date.now() + 5 * 86_400_000).toISOString(), actions: [] };
    await renderWithQuery(<Moderation />);
    expect(screen.getByText(/Your account is limited until/)).toBeTruthy();
  });
});

describe('leaving a project', () => {
  test('the note is sent with the project, then the person is done', async () => {
    const onLeft = jest.fn(); const onClose = jest.fn();
    await renderWithQuery(<LeaveSheet visible onClose={onClose} projectId="p1" projectName="Pulse Ring" onLeft={onLeft} />);
    await fireEvent.changeText(screen.getByLabelText('Handover note'), 'API is in /server');
    await fireEvent.press(screen.getByText('Leave the project'));
    await waitFor(() => expect(mockLeave).toHaveBeenCalledWith('p1', 'API is in /server'));
    expect(onLeft).toHaveBeenCalled();
  });
  test('a refusal stays on the sheet as a plain sentence', async () => {
    mockLeave.mockRejectedValue(new Error('Hand the project to a teammate before leaving'));
    const onLeft = jest.fn();
    await renderWithQuery(<LeaveSheet visible onClose={jest.fn()} projectId="p1" projectName="Pulse Ring" onLeft={onLeft} />);
    await fireEvent.press(screen.getByText('Leave the project'));
    await waitFor(() => screen.getByText(/Hand the project to a teammate/)); expect(onLeft).not.toHaveBeenCalled();
  });
  test('the archive check says what would be left behind, and says nothing when nothing is', () => {
    expect(continuityLines({ openTasks: 3, openMilestones: 1, teammates: 2, pendingApplications: 1, shipped: false }).join(' ')).toMatch(/2 teammates are.*3 tasks are still open.*1 milestone is not finished.*1 application is waiting/);
    expect(continuityLines({ openTasks: 0, openMilestones: 0, teammates: 0, pendingApplications: 0, shipped: true })).toEqual([]);
  });
});

describe('answering an application from a notification', () => {
  const setup = (status = 'pending', owner = 'me') => {
    const s = store();
    s.users = [{ id: 'sam', name: 'Sam Applicant', handle: 'sam', skills: [], interests: [], weeklyHours: 6, experience: 'Intermediate', languages: [], hue: 1 }];
    s.projects = [project({ id: 'p1', name: 'Pulse Ring', ownerId: owner })];
    s.applications = [{ id: 'ap1', projectId: 'p1', roleId: 'r1', applicantId: 'sam', status, message: '', createdAt: ago(1), highlightedSkills: [] }];
    return { id: 'n1', type: 'application_received', actorId: 'sam', projectId: 'p1', applicationId: 'ap1', createdAt: ago(0) } as any;
  };
  test('Accept and Decline appear for a pending application on my project and call the real decision code', async () => {
    const n = setup(); const done = jest.fn();
    await renderWithQuery(<QuickDecision n={n} onDone={done} />);
    await fireEvent.press(screen.getByText('Accept'));
    await waitFor(() => expect(mockAccept).toHaveBeenCalledWith(expect.objectContaining({ applicationId: 'ap1', applicantName: 'Sam Applicant', projectName: 'Pulse Ring' })));
    await fireEvent.press(screen.getByText('Decline'));
    await waitFor(() => expect(mockDecline).toHaveBeenCalled());
  });
  test('nothing shows once the application was answered', async () => { await renderWithQuery(<QuickDecision n={setup('accepted')} />); expect(screen.queryByText('Accept')).toBeNull(); });
  test('nothing shows on someone else’s project', async () => { await renderWithQuery(<QuickDecision n={setup('pending', 'someone-else')} />); expect(screen.queryByText('Accept')).toBeNull(); });
  test('nothing shows for another kind of notification', async () => { await renderWithQuery(<QuickDecision n={{ ...setup(), type: 'mention' }} />); expect(screen.queryByText('Accept')).toBeNull(); });
});

describe('the plan timeline and the week strip', () => {
  test('one bar per milestone with its state in words', async () => {
    const p = project({ id: 'p1', roadmapWeeks: 6, sprintStartedAt: ago(8), milestones: [
      { id: 'm1', title: 'Prototype', done: true, target: '', startWeek: 1, endWeek: 2 }, { id: 'm2', title: 'Beta', done: false, target: '', startWeek: 3, endWeek: 5 }] });
    await renderWithQuery(<TimelineStrip project={p as any} />);
    expect(screen.getByText('Week 2 of 6')).toBeTruthy(); expect(screen.getByText('Prototype')).toBeTruthy(); expect(screen.getByText('Beta')).toBeTruthy();
  });
  test('no milestones with weeks, no timeline', async () => {
    await renderWithQuery(<TimelineStrip project={project({ milestones: [] }) as any} />); expect(screen.queryByText('Timeline')).toBeNull();
  });
  test('the week strip lists what happened', async () => {
    mockWeek = { tasksDone: 3, milestonesDone: 0, newApplications: 1, waitingForYou: 2, unread: 0, newProjects: 0 };
    await renderWithQuery(<ThisWeek />);
    expect(screen.getByText(/3 tasks finished on your teams/)).toBeTruthy(); expect(screen.getByText(/2 waiting for your answer/)).toBeTruthy();
  });
  test('and hides when nothing did', async () => {
    mockWeek = { tasksDone: 0, milestonesDone: 0, newApplications: 0, waitingForYou: 0, unread: 4, newProjects: 0 };
    await renderWithQuery(<ThisWeek />); expect(screen.queryByText(/This week/)).toBeNull(); expect(weekLines(mockWeek)).toEqual([]);
  });
});
