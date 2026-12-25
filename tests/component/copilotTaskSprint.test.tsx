import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { CopilotTaskHelp } from '@/components/workspace/CopilotTaskHelp';
import { NextSprintSheet } from '@/components/roadmap/NextSprintSheet';
import { ago, project, renderWithQuery } from './helpers';

// Copilot inside one task (explain / break down / approach), and the sprint-end review draft.
const mockAsk = jest.fn(); const mockCreate = jest.fn();
jest.mock('@/lib/copilotAssist', () => ({ ...jest.requireActual('@/lib/copilotAssist'), askAssist: (...a: any[]) => mockAsk(...a), copyText: jest.fn(async () => true) }));
jest.mock('@/lib/roadmapPlan', () => ({ ...jest.requireActual('@/lib/roadmapPlan'), createTask: (...a: any[]) => mockCreate(...a) }));
const EMPTY = { answer: '', items: [], suggested_text: '', questions: [], projects: [], tasks: [] };
const TASK = 'a1a1a1a1-b2b2-4c3c-8d4d-e5e5e5e5e5e5';
beforeEach(() => { jest.clearAllMocks(); mockCreate.mockResolvedValue(undefined); });

describe('Help with this task', () => {
  test('it is closed until asked; "Break it into steps" sends this task and shows suggestions without changing anything', async () => {
    mockAsk.mockImplementation(async (_b: any, onText: any) => { onText?.('First, split the screen'); return { ok: true, result: { ...EMPTY, answer: 'Do it in three steps.', tasks: [{ title: 'Design the upload form', done_when: 'It renders' }, { title: 'Wire the upload call', done_when: 'A file uploads' }] } }; });
    await renderWithQuery(<CopilotTaskHelp projectId="p1" taskId={TASK} milestoneId="m1" isOwner={false} onChanged={jest.fn(async () => {})} />);
    expect(screen.queryByText('Break it into steps')).toBeNull();
    await fireEvent.press(screen.getByText('Help with this task'));
    await fireEvent.press(screen.getByText('Break it into steps'));
    expect(mockAsk).toHaveBeenCalledWith({ kind: 'task_help', projectId: 'p1', taskId: TASK, question: expect.stringMatching(/smaller steps/) }, expect.any(Function));
    await waitFor(() => screen.getByText('Do it in three steps.'));
    expect(screen.getByText('Design the upload form')).toBeTruthy(); expect(screen.queryByText(/Add \d to the board/)).toBeNull();   // a teammate cannot add tasks
    expect(mockCreate).not.toHaveBeenCalled();
  });
  test('the founder can add the ticked steps as tasks in the same phase, only on the button', async () => {
    mockAsk.mockResolvedValue({ ok: true, result: { ...EMPTY, tasks: [{ title: 'Step one', done_when: '' }, { title: 'Step two', done_when: '' }] } });
    const onChanged = jest.fn(async () => {});
    await renderWithQuery(<CopilotTaskHelp projectId="p1" taskId={TASK} milestoneId="m1" isOwner onChanged={onChanged} />);
    await fireEvent.press(screen.getByText('Help with this task')); await fireEvent.press(screen.getByText('Explain this task'));
    await waitFor(() => screen.getByText('Add 2 to the board')); expect(mockCreate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Step two'));
    await fireEvent.press(screen.getByText('Add 1 to the board'));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith('p1', { title: 'Step one', milestoneId: 'm1' }));
    expect(onChanged).toHaveBeenCalled();
  });
  test('your own question is sent; a server problem is a plain sentence', async () => {
    mockAsk.mockResolvedValue({ ok: false, error: 'The Copilot is busy right now. Try again in a minute.' });
    await renderWithQuery(<CopilotTaskHelp projectId="p1" taskId={TASK} isOwner={false} onChanged={jest.fn()} />);
    await fireEvent.press(screen.getByText('Help with this task'));
    await fireEvent.changeText(screen.getByLabelText('Your question about this task'), 'Which library should I use for PDFs?'); await fireEvent.press(screen.getByText('Ask'));
    expect(mockAsk.mock.calls[0][0].question).toBe('Which library should I use for PDFs?');
    await waitFor(() => expect(screen.getByText('The Copilot is busy right now. Try again in a minute.')).toBeTruthy());
  });
});

describe('Draft the phase review with Copilot', () => {
  const sheet = () => render(<NextSprintSheet project={project({ id: 'p1', sprintNumber: 1, sprintStartedAt: ago(10), sprintDays: 14 }) as any} tasks={[{ id: 't', projectId: 'p1', title: 'Done', description: '', status: 'done', createdAt: ago(5), priority: 'normal', blocked: false, blockedReason: '' }] as any} visible onClose={jest.fn()} onChanged={jest.fn(async () => {})} />);
  test('it fills the review and the next focus from this phase’s data; nothing is posted', async () => {
    mockAsk.mockResolvedValue({ ok: true, result: { ...EMPTY, suggested_text: 'We finished the login page. The parser slipped because the PDF library was harder than expected.', items: [{ title: 'Focus for the next phase', detail: 'Finish the parser and start the quiz endpoint.' }] } });
    await sheet();
    await fireEvent.press(screen.getByText('Draft the summary with Copilot'));
    expect(mockAsk).toHaveBeenCalledWith({ kind: 'sprint_review', projectId: 'p1' });
    await waitFor(() => expect(screen.getByDisplayValue(/We finished the login page/)).toBeTruthy());
    expect(screen.getByText(/Drafted from your tasks/)).toBeTruthy();
  });
  test('if the founder already wrote something, they are asked before it is replaced', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await sheet();
    await fireEvent.changeText(screen.getByLabelText(/How did this phase go/), 'My own review');
    await fireEvent.press(screen.getByText('Draft the summary with Copilot'));
    expect(alert).toHaveBeenCalledWith('Replace what you wrote?', expect.any(String), expect.any(Array)); expect(mockAsk).not.toHaveBeenCalled();
  });
  test('a server problem leaves the boxes untouched', async () => {
    mockAsk.mockResolvedValue({ ok: false, error: 'Only the founder can plan or review phases.' });
    await sheet(); await fireEvent.press(screen.getByText('Draft the summary with Copilot'));
    await waitFor(() => expect(screen.getByText('Only the founder can plan or review phases.')).toBeTruthy());
  });
});
