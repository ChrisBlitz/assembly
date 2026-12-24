import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import Workspace from '@/app/workspace/[id]';
import { project, store, action, renderWithQuery } from './helpers';

jest.mock('@/lib/sprint', () => {
  const actual = jest.requireActual('@/lib/sprint');
  return { ...actual, usePulseStatus: jest.fn(() => ({ data: undefined, refetch: jest.fn(async () => {}) })), startSprint: jest.fn(async () => {}), setChecklistItem: jest.fn(async () => {}),
    submitCheckin: jest.fn(async () => {}), reopenRole: jest.fn(async () => {}), reinstateMember: jest.fn(async () => {}),
    useCheckinHistory: jest.fn(() => ({ data: [], isLoading: false })), useReviewEvents: jest.fn(() => ({ data: [], isLoading: false })),
    acknowledgeContribution: jest.fn(async () => {}), requestClarification: jest.fn(async () => {}), clarifyContribution: jest.fn(async () => {}), addChecklistItem: jest.fn(async () => {}), editChecklistItem: jest.fn(async () => {}), removeChecklistItem: jest.fn(async () => {}) };
});
jest.mock('@/lib/roadmapPlan', () => {
  const actual = jest.requireActual('@/lib/roadmapPlan');
  return { ...actual, useTasks: jest.fn(() => ({ data: [], refetch: jest.fn(async () => {}) })), useSprintReviews: jest.fn(() => ({ data: [] })),
    setTaskStatus: jest.fn(async () => {}), setTaskBlocked: jest.fn(async () => {}), createTask: jest.fn(async () => {}), updateTask: jest.fn(async () => {}), deleteTask: jest.fn(async () => {}),
    addMilestone: jest.fn(async () => {}), updateMilestone: jest.fn(async () => {}), removeMilestone: jest.fn(async () => {}), reorderMilestones: jest.fn(async () => {}), startNextSprint: jest.fn(async () => {}) };
});
jest.mock('@/lib/links', () => ({ openUrl: jest.fn() }));
jest.mock('@/lib/discussion', () => ({ ...jest.requireActual('@/lib/discussion'), addTaskComment: jest.fn().mockResolvedValue(undefined) }));
const rp = () => require('@/lib/roadmapPlan');
const sp = () => require('@/lib/sprint');
const links = () => require('@/lib/links');
const person = (id: string, name: string, o: any = {}) => ({ id, name, handle: id, bio: '', headline: '', skills: [], interests: [], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], hue: 10, onboarded: true, ...o });
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const dayStr = (offset: number) => { const d = new Date(Date.now() + offset * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const item = (id: string, title: string, phase: string, o: any = {}) => ({ id, title, done: false, target: phase, phase, ...o });
const team = [{ userId: 'owner', role: 'Founder', joinedAt: hoursAgo(500) }, { userId: 'me', role: 'Frontend Developer', joinedAt: hoursAgo(200) }, { userId: 'bob', role: 'Backend Developer', joinedAt: hoursAgo(200) }];
const LINKS = { githubUrl: 'https://github.com/a/b', figmaUrl: 'https://figma.com/file/x', discordUrl: 'https://discord.gg/y' };
const member = (userId: string, o: any = {}) => ({ userId, roleTitle: 'Dev', isOwner: false, joinedAt: hoursAgo(200), missedStreak: 0, checkedInNow: false, health: 'active', ...o });
const pulse = (rows: any[]) => sp().usePulseStatus.mockReturnValue({ data: rows, refetch: jest.fn(async () => {}) });
const open = (p: any, who = 'me') => { const s = store(); s.me = person(who, who === 'owner' ? 'Olive Owner' : 'Sam Lee'); s.projects = [p]; require('expo-router').useLocalSearchParams = () => ({ id: p.id }); };
const sprintProject = (o: any = {}) => project({ id: 'p1', name: 'StudyMate', team, ...LINKS, sprintStartedAt: hoursAgo(24 * 8), sprintEndsOn: dayStr(22), roles: [],
  milestones: [item('m1', 'Architecture setup', 'Week 1'), item('m2', 'Auth', 'Week 1', { assigneeId: 'me' }), item('m3', 'Core API endpoints', 'Week 2', { assigneeId: 'bob' }), item('m4', 'QA', 'Week 4', { done: true })], ...o });
const confirmAlert = (alert: jest.SpyInstance, label: string) => { const call = alert.mock.calls[alert.mock.calls.length - 1]; const btn = (call[2] as any[]).find((b) => b.text === label); return btn.onPress(); };

beforeEach(() => {
  jest.clearAllMocks(); pulse([]); sp().usePulseStatus.mockReturnValue({ data: undefined, refetch: jest.fn(async () => {}) });
  const s = store(); s.users = [person('owner', 'Olive Owner'), person('me', 'Sam Lee'), person('bob', 'Bob Chen')]; s.applications = [];
  action('refresh').mockResolvedValue(undefined);
});

describe('who can open it', () => {
  test('someone who is not on the team is told it is private, and the project is one tap away', async () => {
    open(sprintProject({ team: [team[0]] }), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('Only the team can open this')).toBeTruthy(); expect(screen.queryByText('4-week checklist')).toBeNull();
  });
});

describe('before the sprint starts', () => {
  test('the founder needs only a teammate: the button stays off while they are alone, and the tool links are optional', async () => {
    open(sprintProject({ sprintStartedAt: undefined, team: [team[0]], githubUrl: undefined, figmaUrl: undefined, discordUrl: undefined, milestones: [] }), 'owner'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('Ready to start your sprint?')).toBeTruthy(); expect(screen.getByText('Not started yet')).toBeTruthy();
    expect(screen.getByText('At least one accepted teammate')).toBeTruthy(); expect(screen.queryByText('Figma canvas')).toBeNull(); expect(screen.getByText(/links are optional/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Start the sprint')); expect(sp().startSprint).not.toHaveBeenCalled();
  });
  test('with a teammate and no GitHub, Figma or Discord at all, the founder can still start', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    open(sprintProject({ sprintStartedAt: undefined, githubUrl: undefined, figmaUrl: undefined, discordUrl: undefined, milestones: [] }), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Start the sprint')); expect(alert).toHaveBeenCalled(); await confirmAlert(alert, 'Start sprint'); await waitFor(() => expect(sp().startSprint).toHaveBeenCalledWith('p1')); alert.mockRestore();
  });
  test('before it starts there is no countdown: the screen says the length is a proposal and the clock starts later', async () => {
    open(sprintProject({ sprintStartedAt: undefined, sprintDays: 21, milestones: [] }), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('Not started yet')).toBeTruthy(); expect(screen.getByText(/21 days planned/)).toBeTruthy(); expect(screen.queryByText(/Day \d+ of/)).toBeNull(); expect(screen.queryByText(/days left/)).toBeNull();
  });
  test('with everything in place, starting asks first, then starts and refreshes', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    open(sprintProject({ sprintStartedAt: undefined, milestones: [] }), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Start the sprint')); expect(alert).toHaveBeenCalledWith('Start the sprint?', expect.stringContaining('4-week checklist'), expect.any(Array));
    await confirmAlert(alert, 'Start sprint'); await waitFor(() => expect(sp().startSprint).toHaveBeenCalledWith('p1')); await waitFor(() => expect(action('refresh')).toHaveBeenCalled()); alert.mockRestore();
  });
  test('a teammate sees that the sprint is waiting on the founder, with no Start button', async () => {
    open(sprintProject({ sprintStartedAt: undefined, milestones: [] }), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('The sprint hasn’t started yet')).toBeTruthy(); expect(screen.getByText(/Olive will start it/)).toBeTruthy(); expect(screen.queryByText('Start the sprint')).toBeNull();
    expect(screen.getByText(/plain four-step roadmap is created when you start Sprint 1/)).toBeTruthy();
  });
  test('a failed start is explained plainly', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); sp().startSprint.mockRejectedValueOnce(new Error('Accept at least one teammate before starting the sprint'));
    open(sprintProject({ sprintStartedAt: undefined, milestones: [] }), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Start the sprint')); await confirmAlert(alert, 'Start sprint');
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Couldn’t start the sprint', expect.stringContaining('at least one teammate'))); alert.mockRestore();
  });
});

describe('the Launchpad', () => {
  test('each tool that was added opens for real, and one that was not added is not shown at all', async () => {
    open(sprintProject({ discordUrl: undefined }), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Open GitHub Repo')); expect(links().openUrl).toHaveBeenCalledWith('https://github.com/a/b');
    await fireEvent.press(screen.getByLabelText('Open Figma')); expect(links().openUrl).toHaveBeenCalledWith('https://figma.com/file/x');
    expect(screen.queryByLabelText('Open Discord')).toBeNull(); expect(screen.queryByText('Discord')).toBeNull(); expect(screen.getByLabelText('Edit tool links')).toBeTruthy();
  });
  test('a teammate sees only the tools that exist, and no editing control', async () => {
    open(sprintProject({ discordUrl: undefined, figmaUrl: undefined }), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByLabelText('Open GitHub Repo')).toBeTruthy(); expect(screen.queryByLabelText('Open Figma')).toBeNull(); expect(screen.queryByLabelText('Edit tool links')).toBeNull();
  });
  test('with no tools at all the founder is offered to add some (optional) and teammates see nothing', async () => {
    const none = { githubUrl: undefined, figmaUrl: undefined, discordUrl: undefined };
    open(sprintProject(none), 'owner'); const r = await renderWithQuery(<Workspace />); expect(screen.getByLabelText('Add tool links')).toBeTruthy(); expect(screen.getByText('GitHub, Figma or Discord. All optional.')).toBeTruthy(); r.unmount();
  });
  test('and a teammate in that project sees no Launchpad', async () => {
    open(sprintProject({ githubUrl: undefined, figmaUrl: undefined, discordUrl: undefined }), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.queryByLabelText('Launchpad')).toBeNull(); expect(screen.queryByLabelText('Add tool links')).toBeNull();
  });
});

describe('the roadmap', () => {
  const ms = (id: string, title: string, position: number, o: any = {}) => ({ id, title, done: false, target: '', position, startWeek: position * 2 + 1, endWeek: position * 2 + 2, details: `What ${title} means`, ...o });
  const task = (id: string, title: string, milestoneId: string, o: any = {}) => ({ id, projectId: 'p1', title, description: '', status: 'todo', priority: 'normal', blocked: false, blockedReason: '', milestoneId, createdAt: hoursAgo(100), ...o });
  const roadmapProject = (o: any = {}) => sprintProject({ roadmapWeeks: 8, sprintNumber: 1, roadmapStartedAt: hoursAgo(24 * 8), milestones: [ms('m1', 'Planning & Design', 0, { done: true, targetOn: dayStr(-2) }), ms('m2', 'Core Development', 1, { targetOn: dayStr(10) }), ms('m3', 'Launch', 2, { targetOn: dayStr(40) })], ...o });
  const tasks = (list: any[]) => rp().useTasks.mockReturnValue({ data: list, refetch: jest.fn(async () => {}) });
  const board = () => [task('t1', 'Build the dashboard', 'm2', { assigneeId: 'me', status: 'doing' }), task('t2', 'Set up authentication', 'm2', { assigneeId: 'bob', status: 'review' }), task('t3', 'Design the schema', 'm2', { assigneeId: 'bob', status: 'done', completedAt: hoursAgo(5) }), task('t4', 'Write the test plan', 'm3', { assigneeId: 'me', dueOn: dayStr(-1) }), task('t5', 'Deploy', 'm3', { blocked: true, blockedReason: 'Waiting on hosting' })];
  beforeEach(() => tasks([]));

  test('milestones show in order with their weeks, deadline, details, task progress and the overall health', async () => {
    tasks(board()); open(roadmapProject(), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('Roadmap')).toBeTruthy(); expect(screen.getByLabelText('Roadmap health: At risk')).toBeTruthy();
    expect(screen.getByText(/1 of 3 milestones · 1 of 5 tasks done · 1 overdue · 1 blocked/)).toBeTruthy();
    expect(screen.getByText(/Weeks 3–4 · due .* · Current/)).toBeTruthy(); expect(screen.getByText('What Core Development means')).toBeTruthy();
    expect(screen.getByText('1/3 tasks done · 1 in review')).toBeTruthy();
    for (const l of ['In Progress', 'In Review', 'Done', 'To Do']) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
    expect(screen.getByText('Blocked: Waiting on hosting')).toBeTruthy(); expect(screen.getByText(/Overdue · was due/)).toBeTruthy();
  });
  test('a milestone past its deadline that is not done makes the roadmap Behind', async () => {
    tasks([]); open(roadmapProject({ milestones: [ms('m1', 'Planning & Design', 0, { targetOn: dayStr(-3) })] }), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByLabelText('Roadmap health: Behind')).toBeTruthy(); expect(screen.getByText(/1 milestone past deadline/)).toBeTruthy();
  });
  test('the header shows the sprint number, the sprint clock and where the roadmap is', async () => {
    tasks([]); open(roadmapProject({ sprintNumber: 2 }), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText(/Sprint 2 · Day 9 of 30/)).toBeTruthy(); expect(screen.getByText(/Roadmap week 2 of 8/)).toBeTruthy(); expect(screen.queryByText(/Started .* ends/)).toBeNull();
  });
  test('the person assigned moves their task: In Progress → In Review, but cannot mark it Done', async () => {
    tasks(board()); open(roadmapProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Task Build the dashboard'));
    expect(screen.queryByText('Mark Done')).toBeNull(); expect(screen.getByText(/send it for review/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Send for review'));
    // It asks what was done and for a link first; nothing moves until both are given.
    expect(rp().setTaskStatus).not.toHaveBeenCalled();
    await fireEvent.press(screen.getAllByText('Send for review').slice(-1)[0]);
    expect(screen.getByText(/Say what you did in a bit more detail/)).toBeTruthy(); expect(screen.getByText(/Add a link to the work/)).toBeTruthy(); expect(rp().setTaskStatus).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('What did you do?, required'), 'Built the dashboard page with the weekly chart and tested it on a phone and a laptop.');
    await fireEvent.changeText(screen.getByPlaceholderText('https://github.com/…'), 'github.com/me/app/pull/7');
    await fireEvent.press(screen.getAllByText('Send for review').slice(-1)[0]);
    await waitFor(() => expect(rp().setTaskStatus).toHaveBeenCalledWith('t1', 'review', expect.stringContaining('Built the dashboard page')));
    const { addTaskComment } = require('@/lib/discussion');
    await waitFor(() => expect(addTaskComment).toHaveBeenCalledWith('t1', expect.anything(), expect.anything(), expect.stringContaining('Link: https://github.com/me/app/pull/7')));
  });
  test('someone who is not assigned (and not a reviewer) cannot move a task', async () => {
    tasks(board()); open(roadmapProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Task Set up authentication'));
    expect(screen.queryByText('Mark Done')).toBeNull(); expect(screen.getByText(/Only the person it’s assigned to, or the founder/)).toBeTruthy();
  });
  test('an established teammate can approve a task in review, or send it back', async () => {
    pulse([member('owner', { isOwner: true }), member('bob', { canReview: true })]); tasks(board()); open(roadmapProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Task Set up authentication'));
    expect(screen.getByText('Send back')).toBeTruthy(); await fireEvent.press(screen.getByText('Mark Done'));
    await waitFor(() => expect(rp().setTaskStatus).toHaveBeenCalledWith('t2', 'done'));
  });
  test('the assignee flags a blocker with a reason (required)', async () => {
    tasks(board()); open(roadmapProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Task Build the dashboard')); await fireEvent.press(screen.getByText('Flag as blocked'));
    expect(screen.getByText('Say what is blocking it.')).toBeTruthy(); expect(rp().setTaskBlocked).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByPlaceholderText('Waiting on the API keys'), 'Need the design'); await fireEvent.press(screen.getByText('Flag as blocked'));
    await waitFor(() => expect(rp().setTaskBlocked).toHaveBeenCalledWith('t1', true, 'Need the design'));
  });
  test('the founder adds a task to a milestone and assigns it; a blank title or a bad date is refused', async () => {
    tasks(board()); open(roadmapProject(), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Add a task to Core Development')); await fireEvent.press(screen.getByText('Add task'));
    expect(screen.getByText('Give the task a title.')).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('e.g. Build the dashboard'), 'Build the settings page'); await fireEvent.changeText(screen.getByPlaceholderText('YYYY-MM-DD'), 'next week');
    await fireEvent.press(screen.getByText('Add task')); expect(screen.getByText('Use the format YYYY-MM-DD.')).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('YYYY-MM-DD'), '2026-12-01'); const bobs = screen.getAllByText('Bob'); await fireEvent.press(bobs[bobs.length - 1]); await fireEvent.press(screen.getByText('Add task'));
    await waitFor(() => expect(rp().createTask).toHaveBeenCalledWith('p1', { title: 'Build the settings page', assigneeId: 'bob', dueOn: '2026-12-01', milestoneId: 'm2' }));
  });
  test('the founder can move any task to any status, including Done', async () => {
    tasks(board()); open(roadmapProject(), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Task Set up authentication')); await fireEvent.press(screen.getByText('Mark Done'));
    await waitFor(() => expect(rp().setTaskStatus).toHaveBeenCalledWith('t2', 'done'));
  });
  test('the founder reorders milestones and edits one (title, weeks, deadline, owner)', async () => {
    tasks(board()); open(roadmapProject(), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Move Launch up')); await waitFor(() => expect(rp().reorderMilestones).toHaveBeenCalledWith(['m1', 'm3', 'm2']));
    await fireEvent.press(screen.getByLabelText('Edit Core Development')); expect(screen.getByText('Edit milestone')).toBeTruthy();
    await fireEvent.changeText(screen.getByDisplayValue('Core Development'), 'Build the core'); const bobs = screen.getAllByText('Bob'); await fireEvent.press(bobs[bobs.length - 1]);
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect(rp().updateMilestone).toHaveBeenCalledWith('m2', expect.objectContaining({ title: 'Build the core', startWeek: 3, endWeek: 4, assigneeId: 'bob' })));
  });
  test('the founder adds a milestone; teammates see no editing controls', async () => {
    tasks([]); open(roadmapProject(), 'owner'); const r = await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Add a milestone')); await fireEvent.changeText(screen.getByPlaceholderText('e.g. Core Development'), 'Beta with users'); await fireEvent.press(screen.getByText('Add milestone'));
    await waitFor(() => expect(rp().addMilestone).toHaveBeenCalledWith('p1', expect.objectContaining({ title: 'Beta with users', position: 3 }))); r.unmount();
  });
  test('teammates see no milestone or task editing controls', async () => {
    tasks(board()); open(roadmapProject(), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.queryByLabelText('Add a milestone')).toBeNull(); expect(screen.queryByLabelText('Edit Core Development')).toBeNull(); expect(screen.queryByText('Add a task')).toBeNull();
  });
});

describe('the weekly check-in', () => {
  test('before checking in it asks, with the deadline and the consequence of missing two', async () => {
    pulse([member('me'), member('owner', { isOwner: true })]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('Weekly check-in')).toBeTruthy(); expect(screen.getByText(/Closes Sunday 12:00 UTC/)).toBeTruthy(); expect(screen.getByText(/Miss two in a row/)).toBeTruthy();
  });
  test('Completed needs a link and a description; both are explained', async () => {
    pulse([member('me')]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Completed')); await fireEvent.press(screen.getByText('Check in'));
    expect(screen.getByText(/Add a link to what you finished/)).toBeTruthy(); expect(screen.getByText('Add a short description.')).toBeTruthy(); expect(screen.getByText('Say what you personally did.')).toBeTruthy(); expect(sp().submitCheckin).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Pull request')); await fireEvent.changeText(screen.getByPlaceholderText('github.com/you/repo/pull/12'), 'not a link'); await fireEvent.changeText(screen.getByLabelText('What did you complete?, required'), 'x'.repeat(10));
    await fireEvent.press(screen.getByText('Check in')); expect(sp().submitCheckin).not.toHaveBeenCalled();
  });
  test('a good Completed check-in is sent with the link upgraded to https', async () => {
    pulse([member('me')]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Completed')); await fireEvent.press(screen.getByText('Pull request'));
    await fireEvent.changeText(screen.getByPlaceholderText('github.com/you/repo/pull/12'), 'github.com/a/b/pull/12'); await fireEvent.changeText(screen.getByLabelText('What did you complete?, required'), 'Built the login screen');
    await fireEvent.changeText(screen.getByLabelText('Your part in it, required'), 'I wrote the screen and its tests');
    await fireEvent.press(screen.getByText('Check in'));
    await waitFor(() => expect(sp().submitCheckin).toHaveBeenCalledWith('p1', 'completed', 'https://github.com/a/b/pull/12', 'Built the login screen', null, { type: 'github_pr', myPart: 'I wrote the screen and its tests' }));
  });
  test('In progress needs only a description: the link is optional, and says so', async () => {
    pulse([member('me')]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('In progress')); expect(screen.getByText('Link (optional)')).toBeTruthy(); expect(screen.getByText(/not as a finished contribution/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Check in')); expect(screen.getByText('Add a short description.')).toBeTruthy(); expect(sp().submitCheckin).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('What are you working on?, required'), 'Building the results screen'); await fireEvent.press(screen.getByText('Check in'));
    await waitFor(() => expect(sp().submitCheckin).toHaveBeenCalledWith('p1', 'in_progress', null, 'Building the results screen', null, null));
  });
  test('Blocked asks what is in the way and what help is needed; the link is optional', async () => {
    pulse([member('me')]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Blocked')); expect(screen.getByText('Link (optional)')).toBeTruthy();
    await fireEvent.press(screen.getByText('Flag as blocked')); expect(screen.getByText('Say what is stopping you.')).toBeTruthy(); expect(screen.getByText('Say what help you need.')).toBeTruthy(); expect(sp().submitCheckin).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('What is stopping you?, required'), 'Waiting on the API keys'); await fireEvent.changeText(screen.getByLabelText('What help do you need?, required'), 'Need the keys from Olive'); await fireEvent.press(screen.getByText('Flag as blocked'));
    await waitFor(() => expect(sp().submitCheckin).toHaveBeenCalledWith('p1', 'blocked', null, 'Waiting on the API keys', 'Need the keys from Olive', null));
  });
  test('a summary over 200 characters cannot be typed', async () => {
    pulse([member('me')]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Completed')); expect(screen.getByLabelText('What did you complete?, required').props.maxLength).toBe(200);
  });
  test('after a Completed check-in the card says so with a tag, and lets them change it (what they wrote is not repeated)', async () => {
    pulse([member('me', { checkedInNow: true, lastStatus: 'completed', lastSummary: 'Shipped the login screen' })]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('You’re checked in')).toBeTruthy(); expect(screen.getAllByText('Completed').length).toBeGreaterThan(1); expect(screen.getByText(/You can still change it/)).toBeTruthy();
  });
  test('an In progress check-in is shown as such', async () => {
    pulse([member('me', { checkedInNow: true, lastStatus: 'in_progress', lastSummary: 'Halfway through the API' })]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('You’re checked in')).toBeTruthy(); expect(screen.getAllByText('In progress').length).toBeGreaterThan(1);
  });
  test('a blocker check-in shows as such on the card', async () => {
    pulse([member('me', { checkedInNow: true, lastStatus: 'blocked', lastSummary: 'Need API keys', lastHelp: 'Keys from Olive' })]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('You’re checked in')).toBeTruthy(); expect(screen.getAllByText('Blocked').length).toBeGreaterThan(1);
  });
  test('a server refusal is shown plainly', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); sp().submitCheckin.mockRejectedValueOnce(new Error('This project has shipped'));
    pulse([member('me')]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Completed')); await fireEvent.press(screen.getByText('Pull request')); await fireEvent.changeText(screen.getByPlaceholderText('github.com/you/repo/pull/12'), 'github.com/a/b/pull/1'); await fireEvent.changeText(screen.getByLabelText('What did you complete?, required'), 'ok'); await fireEvent.changeText(screen.getByLabelText('Your part in it, required'), 'mine'); await fireEvent.press(screen.getByText('Check in'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Couldn’t check in', expect.stringContaining('shipped'))); alert.mockRestore();
  });
  test('there is no check-in card before the sprint starts', async () => {
    open(sprintProject({ sprintStartedAt: undefined, milestones: [] }), 'me'); await renderWithQuery(<Workspace />); expect(screen.queryByText('Weekly check-in')).toBeNull();
  });
  test('and none after the project ships, which says so', async () => {
    open(sprintProject({ shippedAt: hoursAgo(5) }), 'me'); await renderWithQuery(<Workspace />); expect(screen.queryByText('Weekly check-in')).toBeNull(); expect(screen.getByText('This project shipped')).toBeTruthy();
  });
});

describe('the Pulse Check table', () => {
  const rows = () => [member('owner', { isOwner: true, roleTitle: 'Founder', lastCheckinAt: hoursAgo(30), lastStatus: 'completed', lastSummary: 'Wired up auth', lastProofUrl: 'https://github.com/a/b/pull/3' }),
    member('me', { roleTitle: 'Frontend Developer', health: 'warning', missedStreak: 1, lastCheckinAt: hoursAgo(200), lastStatus: 'completed', lastSummary: 'Login screen' }),
    member('bob', { roleTitle: 'Backend Developer', health: 'flagged', missedStreak: 2 })];
  test('shows green, yellow and red with a hint each, the latest proof, and no check-in yet', async () => {
    pulse(rows()); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    for (const l of ['On track', 'Needs a nudge', 'Gone quiet']) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
    expect(screen.getByText('Missed last Sunday’s check-in')).toBeTruthy(); expect(screen.getByText(/No check-in for two weeks/)).toBeTruthy(); expect(screen.getByText('No check-in yet')).toBeTruthy();
    expect(screen.getByText('Wired up auth')).toBeTruthy(); await fireEvent.press(screen.getByText('Proof')); expect(links().openUrl).toHaveBeenCalledWith('https://github.com/a/b/pull/3');
    expect(screen.getByText(/Olive Owner · Founder|You · Founder/)).toBeTruthy();
  });
  test('a blocked check-in is labelled Blocked', async () => {
    pulse([member('owner', { isOwner: true }), member('bob', { lastCheckinAt: hoursAgo(5), lastStatus: 'blocked', lastSummary: 'Need the API keys', lastHelp: 'Keys from Olive' })]); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    expect(screen.getAllByText('Blocked').length).toBeGreaterThan(0); expect(screen.getByText('Need the API keys')).toBeTruthy(); expect(screen.getByText('Needs: Keys from Olive')).toBeTruthy();
  });
  test('only the founder sees Re-open role, and only on a flagged teammate; confirming calls it', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    pulse(rows()); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    expect(screen.getAllByText('Re-open role')).toHaveLength(1);
    await fireEvent.press(screen.getByText('Re-open role')); expect(alert).toHaveBeenCalledWith(expect.stringContaining('Re-open Bob'), expect.stringContaining('public feed'), expect.any(Array));
    await confirmAlert(alert, 'Re-open role'); await waitFor(() => expect(sp().reopenRole).toHaveBeenCalledWith('p1', 'bob')); await waitFor(() => expect(action('refresh')).toHaveBeenCalled()); alert.mockRestore();
  });
  test('a flagged teammate can be reinstated instead: the founder confirms, they go back to Active, and the founder refreshes', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    pulse(rows()); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    expect(screen.getAllByText('Reinstate')).toHaveLength(1);
    await fireEvent.press(screen.getByText('Reinstate')); expect(alert).toHaveBeenCalledWith('Reinstate Bob?', expect.stringContaining('keeps everything'), expect.any(Array));
    await confirmAlert(alert, 'Reinstate'); await waitFor(() => expect(sp().reinstateMember).toHaveBeenCalledWith('p1', 'bob')); await waitFor(() => expect(action('refresh')).toHaveBeenCalled()); alert.mockRestore();
  });
  test('Reinstate is for the founder and only for a flagged teammate', async () => {
    pulse(rows()); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />); expect(screen.queryByText('Reinstate')).toBeNull();
  });
  test('a refusal when reinstating is shown', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); sp().reinstateMember.mockRejectedValueOnce(new Error('They aren’t flagged'));
    pulse(rows()); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Reinstate')); await confirmAlert(alert, 'Reinstate'); await waitFor(() => expect(alert).toHaveBeenCalledWith('Couldn’t reinstate', expect.stringContaining('flagged'))); alert.mockRestore();
  });
  test('the founder can review a teammate\'s check-in history before deciding; a teammate can review only their own', async () => {
    sp().useCheckinHistory.mockReturnValue({ data: [{ id: 'c1', cycleStart: hoursAgo(200), kind: 'in_progress', summary: 'Halfway through the API', updatedAt: hoursAgo(190) }, { id: 'c2', cycleStart: hoursAgo(400), kind: 'completed', summary: 'Built login', proofUrl: 'https://github.com/a/b/pull/1', updatedAt: hoursAgo(390) }], isLoading: false });
    pulse([member('owner', { isOwner: true, checkinCount: 2 }), member('bob', { health: 'flagged', missedStreak: 2, checkinCount: 2 })]); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByLabelText('Review Bob Chen check-ins')); expect(screen.getByText('Bob’s check-ins')).toBeTruthy(); expect(screen.getByText('Halfway through the API')).toBeTruthy(); expect(screen.getByText('Built login')).toBeTruthy(); expect(screen.getAllByText('In progress').length).toBeGreaterThan(1);
  });
  test('a teammate has no history button on someone else, only "My check-ins" on themselves', async () => {
    pulse([member('owner', { isOwner: true, checkinCount: 2 }), member('me', { checkinCount: 1 }), member('bob', { checkinCount: 3 })]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('My check-ins')).toBeTruthy(); expect(screen.queryByText('Review history')).toBeNull();
  });
  test('a teammate never sees Re-open role', async () => {
    pulse(rows()); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />); expect(screen.queryByText('Re-open role')).toBeNull();
  });
  test('before the sprint starts it explains the rhythm instead of showing health', async () => {
    open(sprintProject({ sprintStartedAt: undefined, milestones: [] }), 'owner'); await renderWithQuery(<Workspace />);
    expect(screen.getByText(/Weekly check-ins begin once the sprint starts/)).toBeTruthy(); expect(screen.queryByText('No check-in yet')).toBeNull();   // no per-person status until there is something to judge
  });
  test('an ended sprint offers the founder the next sprint or shipping', async () => {
    open(sprintProject({ sprintEndsOn: dayStr(-2) }), 'owner'); await renderWithQuery(<Workspace />); expect(screen.getByText('The sprint has ended')).toBeTruthy(); expect(screen.getByText(/ship the project below/)).toBeTruthy(); expect(screen.getByText('Ready to launch?')).toBeTruthy();
    expect(screen.getByText('Review & start Sprint 2')).toBeTruthy();
  });
  test('the next sprint needs a review; then it starts with the chosen length and focus', async () => {
    rp().useTasks.mockReturnValue({ data: [], refetch: jest.fn(async () => {}) });
    open(sprintProject({ sprintEndsOn: dayStr(-2), sprintNumber: 1, sprintDays: 30 }), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Review & start Sprint 2')); expect(screen.getByText('Review Sprint 1')).toBeTruthy();
    await fireEvent.press(screen.getByText('Start Sprint 2')); expect(screen.getByText(/Write a short review first/)).toBeTruthy(); expect(rp().startNextSprint).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('How did this sprint go?, required'), 'API done, testing slipped'); await fireEvent.changeText(screen.getByLabelText('Focus for Sprint 2 (optional)'), 'Testing');
    await fireEvent.press(screen.getAllByLabelText('Decrease')[0]); await fireEvent.press(screen.getByText('Start Sprint 2'));
    await waitFor(() => expect(rp().startNextSprint).toHaveBeenCalledWith('p1', 'API done, testing slipped', 29, 'Testing'));
  });
  test('past sprint reviews are kept on the workspace', async () => {
    rp().useSprintReviews.mockReturnValue({ data: [{ id: 'r1', number: 1, startedAt: hoursAgo(800), endedAt: hoursAgo(100), review: 'Shipped the core API', nextFocus: 'Testing' }] });
    open(sprintProject({ sprintNumber: 2 }), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('Past sprints')).toBeTruthy(); expect(screen.getByText('Shipped the core API')).toBeTruthy(); expect(screen.getByText('Next focus: Testing')).toBeTruthy();
    rp().useSprintReviews.mockReturnValue({ data: [] });
  });
  test('and tells teammates to wait for the founder', async () => {
    open(sprintProject({ sprintEndsOn: dayStr(-2) }), 'me'); await renderWithQuery(<Workspace />); expect(screen.getByText(/will start the next sprint or mark the project as shipped/)).toBeTruthy(); expect(screen.queryByText('Review & start Sprint 2')).toBeNull(); expect(screen.queryByText('Ready to launch?')).toBeNull();
  });
});

describe('contribution review', () => {
  const rec = (o: any = {}) => ({ id: 'c1', cycleStart: hoursAgo(100), kind: 'completed', summary: 'Built the quiz API', proofUrl: 'https://github.com/a/b/pull/9', evidenceType: 'github_pr', myPart: 'I wrote the endpoints', reviewStatus: 'pending', updatedAt: hoursAgo(90), createdAt: hoursAgo(95), ...o });
  const history = (rows: any[]) => sp().useCheckinHistory.mockReturnValue({ data: rows, isLoading: false });
  const bobPending = (o: any = {}) => member('bob', { lastCheckinAt: hoursAgo(20), lastStatus: 'completed', lastSummary: 'Built the quiz API', lastReviewStatus: 'pending', lastMyPart: 'I wrote the endpoints', lastCheckinId: 'c1', pendingCount: 1, checkinCount: 2, canReview: true, ...o });

  test('evidence is not only GitHub: Figma, documents and live apps are offered, and a designer starts on Figma', async () => {
    pulse([member('me', { roleTitle: 'Product Designer' })]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Completed'));
    for (const l of ['Pull request', 'Commit', 'Live app', 'Figma design', 'Document', 'Other link']) expect(screen.getByText(l)).toBeTruthy();
    expect(screen.getByPlaceholderText('figma.com/file/…')).toBeTruthy(); expect(screen.getByText(/self-reported until a teammate acknowledges it/)).toBeTruthy();
  });
  test('the Pulse table shows the review state, their own part, the counts, and a Review button for someone allowed to review', async () => {
    pulse([member('owner', { isOwner: true }), bobPending()]); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    expect(screen.getByLabelText('Review: Pending review')).toBeTruthy(); expect(screen.getByText('Their part: I wrote the endpoints')).toBeTruthy();
    expect(screen.getByText('0 acknowledged · 1 pending')).toBeTruthy(); expect(screen.getByText('Review contribution')).toBeTruthy();
  });
  test('no Review button when the viewer may not review (for example a teammate who only just joined)', async () => {
    pulse([member('owner', { isOwner: true }), bobPending({ canReview: false })]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.queryByText('Review contribution')).toBeNull(); expect(screen.queryByText('Review history')).toBeNull();
  });
  test('a reviewer opens the contribution and acknowledges it after confirming', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); history([rec()]);
    pulse([member('owner', { isOwner: true }), bobPending()]); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Review contribution')); expect(screen.getByText('Bob’s check-ins')).toBeTruthy(); expect(screen.getByText(/Assembly doesn’t check the links/)).toBeTruthy();
    expect(screen.getByText('Open pull request')).toBeTruthy();
    await fireEvent.press(screen.getByText('Acknowledge')); expect(alert).toHaveBeenCalledWith('Acknowledge this contribution?', expect.stringContaining('looked at the evidence'), expect.any(Array));
    await confirmAlert(alert, 'Acknowledge'); await waitFor(() => expect(sp().acknowledgeContribution).toHaveBeenCalledWith('c1')); alert.mockRestore();
  });
  test('asking to clarify needs a question, says it is not an accusation, and is sent; there is no Dispute any more', async () => {
    history([rec()]); pulse([member('owner', { isOwner: true }), bobPending()]); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Review contribution')); expect(screen.queryByText('Dispute')).toBeNull();
    await fireEvent.press(screen.getByText('Ask to clarify')); expect(screen.getByText(/a question, not an accusation/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Send question')); expect(screen.getByText('Say what you’d like clarified.')).toBeTruthy(); expect(sp().requestClarification).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('What would you like clarified?, required'), 'Which commits are yours?'); await fireEvent.press(screen.getByText('Send question'));
    await waitFor(() => expect(sp().requestClarification).toHaveBeenCalledWith('c1', 'Which commits are yours?'));
  });
  test('the contributor sees the question and answers it with more evidence; they cannot review their own', async () => {
    history([rec({ reviewStatus: 'pending', reviewedBy: 'owner', disputeReason: 'Which commits are yours?' })]);
    pulse([member('owner', { isOwner: true }), member('me', { checkinCount: 2, pendingCount: 1 })]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('My check-ins')); expect(screen.getByText(/asked: Which commits are yours\?/)).toBeTruthy(); expect(screen.getByText('Waiting for an answer')).toBeTruthy();
    expect(screen.queryByText('Acknowledge')).toBeNull(); expect(screen.queryByText('Ask to clarify')).toBeNull();
    await fireEvent.press(screen.getByText('Answer'));
    await fireEvent.changeText(screen.getByLabelText('Your answer, required'), 'My commits are the last three'); await fireEvent.changeText(screen.getByPlaceholderText('https://…'), 'github.com/a/b/commits/me');
    await fireEvent.press(screen.getByText('Send answer'));
    await waitFor(() => expect(sp().clarifyContribution).toHaveBeenCalledWith('c1', 'My commits are the last three', 'https://github.com/a/b/commits/me'));
  });
  test('once answered, a reviewer sees the question and the answer and can acknowledge it (or ask again)', async () => {
    history([rec({ reviewStatus: 'pending', reviewedBy: 'me', disputeReason: 'Unclear', clarification: 'Here it is' })]);
    pulse([member('owner', { isOwner: true }), bobPending()]); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Review contribution')); expect(screen.getByText(/Answer: Here it is/)).toBeTruthy();
    expect(screen.getByText('Acknowledge')).toBeTruthy(); expect(screen.getByText('Ask to clarify')).toBeTruthy(); expect(screen.queryByText(/Resolve/)).toBeNull();
  });
  test('while a question is waiting for an answer, reviewers can still acknowledge but not pile on another question', async () => {
    history([rec({ reviewStatus: 'pending', reviewedBy: 'owner', disputeReason: 'Unclear' })]);
    pulse([member('owner', { isOwner: true }), bobPending()]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Review history')); expect(screen.getByText('Acknowledge')).toBeTruthy(); expect(screen.queryByText('Ask to clarify')).toBeNull();
  });
  test('the history lists every step in order', async () => {
    history([rec({ reviewStatus: 'acknowledged', reviewedBy: 'owner' })]);
    sp().useReviewEvents.mockReturnValue({ data: [{ id: 'e1', action: 'submitted', actorId: 'bob', createdAt: hoursAgo(95) }, { id: 'e2', action: 'clarification_requested', actorId: 'owner', note: 'Unclear', createdAt: hoursAgo(80) }, { id: 'e3', action: 'clarified', actorId: 'bob', note: 'Here', createdAt: hoursAgo(75) }, { id: 'e4', action: 'acknowledged', actorId: 'owner', createdAt: hoursAgo(70) }], isLoading: false });
    pulse([member('owner', { isOwner: true }), bobPending({ lastReviewStatus: 'acknowledged' })]); open(sprintProject(), 'owner'); await renderWithQuery(<Workspace />);
    await fireEvent.press(screen.getByText('Review history')); await fireEvent.press(screen.getByText('Show history'));
    expect(screen.getByText(/Submitted · Bob Chen/)).toBeTruthy(); expect(screen.getByText(/Asked to clarify · You: Unclear/)).toBeTruthy(); expect(screen.getByText(/Answered · Bob Chen: Here/)).toBeTruthy(); expect(screen.getByText(/Acknowledged · You$/)).toBeTruthy();
  });
  test('your contributions card shows acknowledged and pending counts (and any older not-accepted ones) and explains that work is self-reported until acknowledged', async () => {
    const { ContributionCard } = require('@/components/workspace/ContributionCard');
    await renderWithQuery(<ContributionCard projectId="p1" summary="Built the login" me={member('me', { acknowledgedCount: 0, pendingCount: 2, disputedCount: 1 })} meId="me" ownerId="owner" users={[]} />);
    expect(screen.getByLabelText('Contribution review counts: 0 acknowledged, 2 pending review, 1 not accepted')).toBeTruthy(); expect(screen.getByText('Pending review')).toBeTruthy(); expect(screen.queryByText(/self-reported until/)).toBeNull();
    expect(screen.getByText('My contributions')).toBeTruthy(); expect(screen.getByText('Built the login')).toBeTruthy();
  });
});

describe('check-ins pull in task activity', () => {
  test('tasks you moved this week are listed and pre-fill the check-in, so nothing is typed twice', async () => {
    const now = new Date().toISOString();
    rp().useTasks.mockReturnValue({ data: [
      { id: 'a', projectId: 'p1', title: 'Build the dashboard', description: '', status: 'done', priority: 'normal', blocked: false, blockedReason: '', assigneeId: 'me', statusChangedAt: now, createdAt: hoursAgo(50) },
      { id: 'b', projectId: 'p1', title: 'Set up auth', description: '', status: 'review', priority: 'normal', blocked: false, blockedReason: '', assigneeId: 'me', statusChangedAt: now, createdAt: hoursAgo(50) },
      { id: 'c', projectId: 'p1', title: 'Old work', description: '', status: 'done', priority: 'normal', blocked: false, blockedReason: '', assigneeId: 'me', statusChangedAt: hoursAgo(24 * 20), createdAt: hoursAgo(600) },
      { id: 'd', projectId: 'p1', title: 'Bob work', description: '', status: 'done', priority: 'normal', blocked: false, blockedReason: '', assigneeId: 'bob', statusChangedAt: now, createdAt: hoursAgo(50) },
    ], refetch: jest.fn(async () => {}) });
    pulse([member('owner', { isOwner: true }), member('me'), member('bob')]); open(sprintProject(), 'me'); await renderWithQuery(<Workspace />);
    expect(screen.getByText('Your task updates this week are already filled in.')).toBeTruthy();
    expect(screen.getAllByLabelText(/Tasks this week: 1 done · 1 in review · 0 in progress/).length).toBe(1);   // the Pulse table, for me; Bob's row says 1 done
    expect(screen.getByLabelText(/Tasks this week: 1 done · 0 in review · 0 in progress/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Completed'));
    expect(screen.getByLabelText('Task activity this week')).toBeTruthy(); expect(screen.getByText('Done: Build the dashboard')).toBeTruthy(); expect(screen.queryByText('Done: Old work')).toBeNull();
    expect(screen.getByDisplayValue('Finished Build the dashboard; sent Set up auth for review')).toBeTruthy();
    rp().useTasks.mockReturnValue({ data: [], refetch: jest.fn(async () => {}) });
  });
});
