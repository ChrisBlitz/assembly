import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { CopilotImprove } from '@/components/CopilotImprove';
import { CopilotTasks } from '@/components/workspace/CopilotTasks';

const mockCall = jest.fn(); const mockCreate = jest.fn();
jest.mock('@/lib/copilotDraft', () => ({ ...jest.requireActual('@/lib/copilotDraft'), callCopilot: (b: any) => mockCall(b) }));
jest.mock('@/lib/roadmapPlan', () => ({ ...jest.requireActual('@/lib/roadmapPlan'), createTask: (...a: any[]) => mockCreate(...a) }));
beforeEach(() => { jest.clearAllMocks(); mockCreate.mockResolvedValue(undefined); });

describe('Improve with Copilot (editing a project)', () => {
  test('it sends the current text and the note; the text changes only on "Use this"', async () => {
    mockCall.mockResolvedValue({ ok: true, data: { suggestion: { text: 'Sharper pitch for developers who like quizzes', what_changed: 'Shorter and aimed at developers.' } } });
    const onUse = jest.fn();
    await render(<CopilotImprove projectId="p1" field="tagline" text="An app that makes quizzes from notes" onUse={onUse} />);
    await fireEvent.press(screen.getByText('Improve with Copilot'));
    await fireEvent.changeText(screen.getByLabelText('What should be better'), 'more appealing to developers');
    await fireEvent.press(screen.getByText('Improve'));
    expect(mockCall).toHaveBeenCalledWith({ mode: 'rewrite', projectId: 'p1', field: 'tagline', text: 'An app that makes quizzes from notes', instruction: 'more appealing to developers' });
    await waitFor(() => screen.getByText('Sharper pitch for developers who like quizzes'));
    expect(onUse).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Use this'));
    expect(onUse).toHaveBeenCalledWith('Sharper pitch for developers who like quizzes');
  });
  test('"Discard" keeps the original', async () => {
    mockCall.mockResolvedValue({ ok: true, data: { suggestion: { text: 'X', what_changed: '' } } });
    const onUse = jest.fn();
    await render(<CopilotImprove projectId="p1" field="description" text="The original description text here" onUse={onUse} />);
    await fireEvent.press(screen.getByText('Improve with Copilot')); await fireEvent.press(screen.getByText('Improve'));
    await waitFor(() => screen.getByText('Discard')); await fireEvent.press(screen.getByText('Discard'));
    expect(onUse).not.toHaveBeenCalled();
  });
});

describe('Suggest tasks with Copilot (workspace)', () => {
  test('it proposes tasks; only the ticked ones are created, on "Add"', async () => {
    mockCall.mockResolvedValue({ ok: true, data: { tasks: [{ title: 'Build the upload screen', done_when: 'A PDF uploads', why: '' }, { title: 'Write the parser', done_when: 'Text comes out', why: '' }], question: '' } });
    const onChanged = jest.fn(async () => {});
    await render(<CopilotTasks projectId="p1" milestoneId="m1" onChanged={onChanged} />);
    await fireEvent.press(screen.getByLabelText('Suggest tasks with Copilot'));
    expect(mockCall).toHaveBeenCalledWith({ mode: 'tasks', projectId: 'p1', milestoneId: 'm1' });
    await waitFor(() => screen.getByText('Add 2 tasks'));
    expect(mockCreate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Write the parser'));      // untick one
    await fireEvent.press(screen.getByText('Add 1 task'));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate).toHaveBeenCalledWith('p1', { title: 'Build the upload screen', milestoneId: 'm1' });
    expect(onChanged).toHaveBeenCalled();
  });
  test('a vague milestone shows Copilot’s question instead of tasks', async () => {
    mockCall.mockResolvedValue({ ok: true, data: { tasks: [], question: 'What does "polish" cover for this milestone?' } });
    await render(<CopilotTasks projectId="p1" milestoneId="m1" onChanged={jest.fn()} />);
    await fireEvent.press(screen.getByLabelText('Suggest tasks with Copilot'));
    await waitFor(() => expect(screen.getByText('What does "polish" cover for this milestone?')).toBeTruthy());
  });
});
