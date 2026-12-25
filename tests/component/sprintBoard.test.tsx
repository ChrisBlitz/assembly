import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ReviewDialog, StartDialog, SubmitDialog } from '@/components/workspace/BoardDialogs';
import { KanbanBoard } from '@/components/workspace/KanbanBoard';
import { renderWithQuery } from './helpers';

// The sprint board: columns, compact cards, and the three popups. Dragging itself is browser-only; the rules it follows are unit-tested (sprintBoard).
const mockStart = jest.fn(); const mockSubmit = jest.fn(); const mockReview = jest.fn();
jest.mock('@/lib/roadmapPlan', () => ({ ...jest.requireActual('@/lib/roadmapPlan'), startTask: (...a: any[]) => mockStart(...a), submitTask: (...a: any[]) => mockSubmit(...a), reviewTask: (...a: any[]) => mockReview(...a), useTaskEvents: () => ({ data: [] }) }));
const task = (o: any = {}): any => ({ id: 't1', projectId: 'p1', title: 'Build login', description: 'Screens and validation', status: 'todo', createdAt: '', priority: 'normal', blocked: false, blockedReason: '', assigneeId: 'bob', ...o });
const bob: any = { id: 'bob', name: 'Bob Builder', handle: 'bob', skills: [], interests: [], weeklyHours: 5, experience: 'Intermediate', languages: [], hue: 1 };
beforeEach(() => { jest.clearAllMocks(); mockStart.mockResolvedValue(undefined); mockSubmit.mockResolvedValue(undefined); mockReview.mockResolvedValue(undefined); });

describe('the board', () => {
  test('four columns with counts; an empty column explains itself; cards show title, owner and no clutter', async () => {
    await renderWithQuery(<KanbanBoard tasks={[task(), task({ id: 't2', title: 'Write docs', status: 'doing', assigneeId: undefined })]} users={[bob]} meId="bob" isOwner={false} state="active" onOpen={jest.fn()} onChanged={jest.fn(async () => {})} />);
    for (const l of ['To Do', 'In Progress', 'In Review', 'Completed']) expect(screen.getByText(l)).toBeTruthy();
    expect(screen.getByText('Build login')).toBeTruthy(); expect(screen.getByText('You')).toBeTruthy(); expect(screen.queryByText('Unassigned')).toBeNull();
    expect(screen.getByText('No submissions waiting for review.')).toBeTruthy(); expect(screen.getByText('Completed tasks will appear here.')).toBeTruthy();
  });
  test('clicking a card opens it (the keyboard and touch way to act on it)', async () => {
    const open = jest.fn(); await renderWithQuery(<KanbanBoard tasks={[task()]} users={[bob]} meId="bob" isOwner={false} state="active" onOpen={open} onChanged={jest.fn(async () => {})} />);
    await fireEvent.press(screen.getByLabelText('Task Build login')); expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
  });
});

describe('starting a task', () => {
  test('a plan of a sentence is required; nothing is saved until Start task', async () => {
    const done = jest.fn(async () => {}); const close = jest.fn();
    await renderWithQuery(<StartDialog task={task()} onClose={close} onDone={done} />);
    expect(screen.getByText('Start working on this task')).toBeTruthy(); expect(screen.getByText(/tell your team what you plan to work on/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Start task')); expect(mockStart).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText(/What are you planning to accomplish/), 'Build the login screen and connect it to the sign-in endpoint');
    await fireEvent.press(screen.getByText('Start task'));
    await waitFor(() => expect(mockStart).toHaveBeenCalledWith('t1', 'Build the login screen and connect it to the sign-in endpoint'));
    expect(done).toHaveBeenCalled(); expect(close).toHaveBeenCalled();
  });
  test('cancelling changes nothing, and a server refusal stays on the dialog', async () => {
    const close = jest.fn(); await renderWithQuery(<StartDialog task={task()} onClose={close} onDone={jest.fn()} />);
    await fireEvent.press(screen.getByText('Cancel')); expect(close).toHaveBeenCalled(); expect(mockStart).not.toHaveBeenCalled();
  });
  test('a refusal stays on the dialog as a sentence and the card is not moved', async () => {
    mockStart.mockRejectedValue(new Error('This task is not part of the active phase')); const done = jest.fn(); const close = jest.fn();
    await renderWithQuery(<StartDialog task={task()} onClose={close} onDone={done} />);
    await fireEvent.changeText(screen.getByLabelText(/What are you planning/), 'Build the login screen and test it'); await fireEvent.press(screen.getByText('Start task'));
    await waitFor(() => screen.getByText(/not part of the active phase/)); expect(done).not.toHaveBeenCalled(); expect(close).not.toHaveBeenCalled();
  });
});

describe('submitting a task', () => {
  test('a summary and a git link are required, an optional screenshot is sent with them, and what they planned is shown', async () => {
    await renderWithQuery(<SubmitDialog task={task({ status: 'doing', startNote: 'Build the login form' })} onClose={jest.fn()} onDone={jest.fn(async () => {})} />);
    expect(screen.getByText('Submit task for review')).toBeTruthy(); expect(screen.getByText('Build the login form')).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Submit for review').slice(-1)[0]); expect(mockSubmit).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText(/What did you accomplish/), 'Implemented the login form and tested bad passwords');
    await fireEvent.press(screen.getAllByText('Submit for review').slice(-1)[0]); expect(mockSubmit).not.toHaveBeenCalled();   // no link yet
    await fireEvent.changeText(screen.getByPlaceholderText('https://github.com/…'), 'https://example.com/me/app');
    expect(screen.getByText(/Use a GitHub, GitLab or Bitbucket link/)).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Submit for review').slice(-1)[0]); expect(mockSubmit).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByPlaceholderText('https://github.com/…'), 'https://github.com/me/app/pull/3');
    await fireEvent.press(screen.getAllByText('Submit for review').slice(-1)[0]);
    await waitFor(() => expect(mockSubmit).toHaveBeenCalledWith('t1', 'Implemented the login form and tested bad passwords', 'https://github.com/me/app/pull/3', null, null));
  });
  test('the screenshot is optional but must be an https link when given', async () => {
    await renderWithQuery(<SubmitDialog task={task({ status: 'doing' })} onClose={jest.fn()} onDone={jest.fn(async () => {})} />);
    await fireEvent.changeText(screen.getByLabelText(/What did you accomplish/), 'Implemented the login form and tested bad passwords');
    await fireEvent.changeText(screen.getByPlaceholderText('https://github.com/…'), 'https://github.com/me/app/pull/3');
    await fireEvent.changeText(screen.getByPlaceholderText('https://…'), 'http://insecure.example/x.png');
    expect(screen.getByText('The link must start with https://')).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('https://…'), 'https://i.imgur.com/a.png');
    await fireEvent.press(screen.getAllByText('Submit for review').slice(-1)[0]);
    await waitFor(() => expect(mockSubmit).toHaveBeenCalledWith('t1', 'Implemented the login form and tested bad passwords', 'https://github.com/me/app/pull/3', null, 'https://i.imgur.com/a.png'));
  });
});

describe('the founder’s review', () => {
  const t = task({ status: 'review', submittedSummary: 'Built it and tested it', acceptance: 'Handles bad passwords' });
  test('approve sends no feedback', async () => {
    await renderWithQuery(<ReviewDialog task={t} start="approve" assigneeName="Bob" onClose={jest.fn()} onDone={jest.fn(async () => {})} />);
    expect(screen.getByText('Built it and tested it')).toBeTruthy(); expect(screen.getByText('Handles bad passwords')).toBeTruthy();
    await fireEvent.press(screen.getByText('Approve')); await waitFor(() => expect(mockReview).toHaveBeenCalledWith('t1', 'approve', null));
  });
  test('sending work back needs written feedback and keeps the reviewer on the dialog until it works', async () => {
    await renderWithQuery(<ReviewDialog task={t} start="changes" assigneeName="Bob" onClose={jest.fn()} onDone={jest.fn(async () => {})} />);
    await fireEvent.press(screen.getByText('Send back')); expect(mockReview).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText(/What needs to change/), 'Handle invalid credentials please'); await fireEvent.press(screen.getByText('Send back'));
    await waitFor(() => expect(mockReview).toHaveBeenCalledWith('t1', 'changes', 'Handle invalid credentials please'));
  });
});
