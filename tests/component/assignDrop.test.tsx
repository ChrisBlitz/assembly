import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AssignDialog } from '@/components/workspace/AssignDialog';
import { renderWithQuery } from './helpers';

// Dropping a task on a teammate asks when and which milestone, then assigns. The database still decides who may assign.
const mockUpdate = jest.fn();
jest.mock('@/lib/roadmapPlan', () => ({ ...jest.requireActual('@/lib/roadmapPlan'), updateTask: (...a: any[]) => mockUpdate(...a) }));
const person: any = { id: 'bob', name: 'Bob Builder', handle: 'bob', skills: [], interests: [], weeklyHours: 5, experience: 'Intermediate', languages: [], hue: 1 };
const task: any = { id: 't1', projectId: 'p1', title: 'Write the API', status: 'todo', milestoneId: 'm1', assigneeId: undefined, blocked: false, createdAt: '' };
const ms: any[] = [{ id: 'm1', title: 'Core API', done: false, target: '' }, { id: 'm2', title: 'Polish', done: false, target: '' }];
beforeEach(() => { jest.clearAllMocks(); mockUpdate.mockResolvedValue(undefined); });

test('it names the person and the task, and assigns with the chosen date and phase', async () => {
  const done = jest.fn(async () => {}); const close = jest.fn();
  await renderWithQuery(<AssignDialog task={task} person={person} milestones={ms} onClose={close} onDone={done} />);
  expect(screen.getAllByText('Assign to Bob').length).toBe(2); expect(screen.getByText('Write the API')).toBeTruthy();
  await fireEvent.press(screen.getByText('In 3 days')); await fireEvent.press(screen.getByText('Polish'));
  await fireEvent.press(screen.getAllByText('Assign to Bob')[1]);
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('t1', { assigneeId: 'bob', dueOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), milestoneId: 'm2' }));
  expect(done).toHaveBeenCalled(); expect(close).toHaveBeenCalled();
});
test('a bad date is refused in plain words and nothing is saved', async () => {
  await renderWithQuery(<AssignDialog task={task} person={person} milestones={ms} onClose={jest.fn()} onDone={jest.fn()} />);
  await fireEvent.changeText(screen.getByLabelText('Due date'), '31/12/2026');
  await fireEvent.press(screen.getAllByText('Assign to Bob')[1]);
  expect(screen.getByText(/YYYY-MM-DD/)).toBeTruthy(); expect(mockUpdate).not.toHaveBeenCalled();
});
test('a refusal from the server stays on the dialog as a sentence', async () => {
  mockUpdate.mockRejectedValue(new Error('Tasks can only be assigned to people on the team'));
  const close = jest.fn();
  await renderWithQuery(<AssignDialog task={task} person={person} milestones={ms} onClose={close} onDone={jest.fn()} />);
  await fireEvent.press(screen.getAllByText('Assign to Bob')[1]);
  await waitFor(() => screen.getByText(/can only be assigned to people on the team/)); expect(close).not.toHaveBeenCalled();
});
