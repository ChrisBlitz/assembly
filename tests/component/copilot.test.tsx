import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { CopilotPanel } from '@/components/CopilotPanel';
import { renderWithQuery } from './helpers';

// The Project Copilot on "Shape the vision": one button, no typing. It plans from the Idea step and hands the plan to the page.
const mockAsk = jest.fn();
jest.mock('@/lib/copilotDraft', () => ({ ...jest.requireActual('@/lib/copilotDraft'), askCopilotLive: (b: any) => mockAsk(b) }));
const PLAN: any = { problem_and_solution: 'p', in_v1: ['a'], out_of_scope: ['b'], roadmap_weeks: 6, milestones: [{ title: 'M1', goal: 'g', start_week: 1, end_week: 2, tasks: [] }], roles: [], risks: [], first_week: [] };
const ctx = { name: 'StudyMate', pitch: 'Quizzes from your lecture notes', category: 'Education', description: '', tech: ['React'], weeks: 8, hoursPerWeek: 6, skills: ['Python'] };
beforeEach(() => jest.clearAllMocks());

test('one press sends what the Idea step holds (no typing) and hands the plan to the page', async () => {
  mockAsk.mockResolvedValue({ ok: true, plan: PLAN, remaining: 7 });
  const onPlan = jest.fn();
  await renderWithQuery(<CopilotPanel ctx={ctx} onPlan={onPlan} />);
  expect(screen.getByText(/StudyMate: Quizzes from your lecture notes/)).toBeTruthy();
  expect(screen.queryByLabelText(/Your idea/)).toBeNull();                       // nothing to retype
  await fireEvent.press(screen.getByText('Generate the plan'));
  expect(mockAsk).toHaveBeenCalledWith(expect.objectContaining({ mode: 'draft', name: 'StudyMate', pitch: 'Quizzes from your lecture notes', category: 'Education', tech: ['React'], weeks: 8, hoursPerWeek: 6, skills: ['Python'] }));
  await waitFor(() => expect(onPlan).toHaveBeenCalledWith(PLAN));
  expect(screen.getByText('Plan filled in by the Copilot')).toBeTruthy(); expect(screen.getByText('Generate again')).toBeTruthy(); expect(screen.getByText(/7 more today/)).toBeTruthy();
});
test('anything already written on the Vision page is sent too', async () => {
  mockAsk.mockResolvedValue({ ok: true, plan: PLAN });
  await renderWithQuery(<CopilotPanel ctx={{ ...ctx, description: 'Only first-year students, PDF only.' }} onPlan={jest.fn()} />);
  await fireEvent.press(screen.getByText('Generate the plan'));
  expect(mockAsk).toHaveBeenCalledWith(expect.objectContaining({ idea: 'Only first-year students, PDF only.' }));
});
test('a problem is shown as a plain sentence and nothing is filled in', async () => {
  mockAsk.mockResolvedValue({ ok: false, error: 'You have used the Copilot 8 times today.' });
  const onPlan = jest.fn();
  await renderWithQuery(<CopilotPanel ctx={ctx} onPlan={onPlan} />);
  await fireEvent.press(screen.getByText('Generate the plan'));
  await waitFor(() => expect(screen.getByText('You have used the Copilot 8 times today.')).toBeTruthy());
  expect(onPlan).not.toHaveBeenCalled();
});
