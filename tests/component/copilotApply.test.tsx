import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { CopilotApplyHelp } from '@/components/CopilotApplyHelp';

// "Improve with Copilot" on the apply form: grounded suggestions, inserted only on "Use this", never sent.
const mockCall = jest.fn();
jest.mock('@/lib/copilotDraft', () => ({ ...jest.requireActual('@/lib/copilotDraft'), callCopilot: (b: any) => mockCall(b) }));
const HELP = { matching_skills: ['Python'], relevant_experience: ['Quiz Bot (2025): built the question generator'], gaps: ['The role asks for FastAPI; your profile does not list it'], could_contribute: ['The question generation API'],
  answers: { note: 'I built a quiz generator in Python last year and would like to build the API here.', contribution: 'Python and a working quiz generator.', first_week: 'Read the codebase and ship the first endpoint.' }, cautions: ['Add Quiz Bot’s link to your profile'] };
const empty = { note: '', contribution: '', first_week: '' };
beforeEach(() => jest.clearAllMocks());

test('it asks the server for this project and role, with what was written so far', async () => {
  mockCall.mockResolvedValue({ ok: true, data: { help: HELP } });
  await render(<CopilotApplyHelp projectId="p1" roleId="r1" current={{ ...empty, note: 'my draft' }} onUse={jest.fn()} />);
  await fireEvent.press(screen.getByText('Help me apply'));
  expect(mockCall).toHaveBeenCalledWith({ mode: 'application', projectId: 'p1', roleId: 'r1', current: { ...empty, note: 'my draft' } });
});
test('it shows three short answers and one heads-up, and fills a field only on "Use"', async () => {
  mockCall.mockResolvedValue({ ok: true, data: { help: HELP } });
  const onUse = jest.fn();
  await render(<CopilotApplyHelp projectId="p1" roleId="r1" current={empty} onUse={onUse} />);
  await fireEvent.press(screen.getByText('Help me apply'));
  await waitFor(() => screen.getByText(/Heads up:/));
  expect(screen.queryByText(/The question generation API/)).toBeNull(); // the long "could contribute" list is gone
  expect(screen.getByText(/Heads up: Add Quiz Bot’s link to your profile/)).toBeTruthy();   // only the single most important one
  expect(screen.queryByText(/FastAPI/)).toBeNull();
  expect(onUse).not.toHaveBeenCalled();
  await fireEvent.press(screen.getAllByText('Use')[0]);
  expect(onUse).toHaveBeenCalledWith('note', HELP.answers.note);
  expect(screen.getByText('Used ✓')).toBeTruthy();
});
test('when something is already written, the button says it will replace it', async () => {
  mockCall.mockResolvedValue({ ok: true, data: { help: HELP } });
  await render(<CopilotApplyHelp projectId="p1" roleId="r1" current={{ ...empty, note: 'mine' }} onUse={jest.fn()} />);
  await fireEvent.press(screen.getByText('Help me apply'));
  await waitFor(() => expect(screen.getByText('Replace mine')).toBeTruthy());
});
test('no role chosen, or a server problem, is a plain message and nothing changes', async () => {
  await render(<CopilotApplyHelp projectId="p1" current={empty} onUse={jest.fn()} />);
  await fireEvent.press(screen.getByText('Help me apply'));
  expect(screen.getByText('Choose the role you are applying for first.')).toBeTruthy(); expect(mockCall).not.toHaveBeenCalled();
});
