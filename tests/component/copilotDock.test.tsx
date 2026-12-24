import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { CopilotDock } from '@/components/CopilotDock';
import { ago, project, renderWithQuery, role, store } from './helpers';

// The Copilot button on every signed-in page: page-aware actions, suggestions only.
const mockAsk = jest.fn(); const mockCreate = jest.fn();
let mockPath = '/discover';
jest.mock('expo-router', () => ({ usePathname: () => mockPath, useGlobalSearchParams: () => ({}), router: { push: jest.fn(), navigate: jest.fn(), back: jest.fn(), replace: jest.fn(), dismiss: jest.fn(), canGoBack: jest.fn(() => false) }, useFocusEffect: jest.fn(), useLocalSearchParams: () => ({}), useNavigation: () => ({ dispatch: jest.fn() }), usePreventRemove: jest.fn(), Link: 'Link' }));
jest.mock('@/lib/copilotAssist', () => ({ ...jest.requireActual('@/lib/copilotAssist'), askAssist: (b: any) => mockAsk(b), copyText: jest.fn(async () => true) }));
jest.mock('@/lib/roadmapPlan', () => ({ ...jest.requireActual('@/lib/roadmapPlan'), createTask: (...a: any[]) => mockCreate(...a) }));
const EMPTY = { answer: '', items: [], suggested_text: '', questions: [], projects: [], tasks: [] };
const ID = '3f2a9c1e-5b7d-4e8a-9c2b-1d4e6f8a0b3c';
beforeEach(() => {
  jest.clearAllMocks(); mockPath = '/discover'; mockCreate.mockResolvedValue(undefined);
  store().me = { id: 'me', name: 'Sam Lee', skills: ['Python'], interests: [], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], hue: 100, onboarded: true };
  store().projects = [project({ id: ID, name: 'Quiz Lab', tagline: 'Quizzes from notes', ownerId: 'me', team: [{ userId: 'me', role: 'Founder', joinedAt: ago(5) }], roles: [role()], milestones: [{ id: 'm1', title: 'Upload', done: false, position: 0 }] })];
});
const open = async () => { await renderWithQuery(<CopilotDock />); await fireEvent.press(screen.getByLabelText('Open Copilot')); };

test.each(['/create-copilot', '/create', '/apply/x', '/sign-in'])('it is hidden on %s, where the page has its own Copilot or it would get in the way', async (p) => {
  mockPath = p; await renderWithQuery(<CopilotDock />);
  expect(screen.queryByLabelText('Open Copilot')).toBeNull();
});
test('Discover: it asks what you are looking for, searches, and shows only real projects with a link', async () => {
  mockAsk.mockResolvedValue({ ok: true, result: { ...EMPTY, answer: 'Two projects fit.', projects: [{ id: ID, why: 'Your Python matches the backend role.', gaps: 'No FastAPI on your profile.' }, { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', why: 'a project that is not in the app', gaps: '' }] } });
  await open();
  await fireEvent.press(screen.getByText('Find projects for me'));
  await fireEvent.changeText(screen.getByLabelText('What kind of project are you looking for?'), 'beginner-friendly Python projects');
  await fireEvent.press(screen.getByText('Ask Copilot'));
  expect(mockAsk).toHaveBeenCalledWith({ kind: 'discover', question: 'beginner-friendly Python projects', projectId: undefined });
  await waitFor(() => screen.getByText('Quiz Lab'));
  expect(screen.getByText('Your Python matches the backend role.')).toBeTruthy(); expect(screen.getByText('Gaps: No FastAPI on your profile.')).toBeTruthy();
  expect(screen.getAllByText('View project')).toHaveLength(1);                    // the unknown id is not shown
  await fireEvent.press(screen.getByText('View project'));
  expect(router.push).toHaveBeenCalledWith(`/project/${ID}`);
});
test('Home: "next steps" runs straight away with no typing', async () => {
  mockPath = '/'; mockAsk.mockResolvedValue({ ok: true, result: { ...EMPTY, items: [{ title: 'Finish "Upload screen"', detail: 'It is due soon.' }] } });
  await open(); await fireEvent.press(screen.getByText('What should I work on next?'));
  await waitFor(() => screen.getByText('Finish "Upload screen"')); expect(mockAsk).toHaveBeenCalledWith(expect.objectContaining({ kind: 'next_steps' }));
});
test('Workspace (founder): a drafted update is shown to copy, never sent; sprint planning offers ticked tasks that are added only on "Add"', async () => {
  mockPath = `/workspace/${ID}`;
  mockAsk.mockResolvedValueOnce({ ok: true, result: { ...EMPTY, suggested_text: 'Update: finished the upload screen.' } })
    .mockResolvedValueOnce({ ok: true, result: { ...EMPTY, items: [{ title: 'Goal: parsing works', detail: '' }], tasks: [{ title: 'Write the PDF parser', done_when: 'Text comes out' }, { title: 'Add the quiz endpoint', done_when: 'Returns 5 questions' }] } });
  await open();
  await fireEvent.press(screen.getByText('Draft a project update'));
  await waitFor(() => screen.getByText('Update: finished the upload screen.'));
  expect(screen.getByText(/Nothing is sent or saved/)).toBeTruthy(); expect(mockAsk).toHaveBeenCalledWith({ kind: 'update_draft', question: '', projectId: ID });
  await fireEvent.press(screen.getByText('Plan the next sprint'));
  await waitFor(() => screen.getByText('Add 2 to the board'));
  expect(mockCreate).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Add the quiz endpoint'));            // untick one
  await fireEvent.press(screen.getByText('Add 1 to the board'));
  await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
  expect(mockCreate).toHaveBeenCalledWith(ID, { title: 'Write the PDF parser', milestoneId: 'm1' });
});
test('Workspace: a teammate (not the founder) is not offered sprint planning, and a non-member sees a plain message', async () => {
  mockPath = `/workspace/${ID}`;
  store().projects = [project({ id: ID, name: 'Quiz Lab', ownerId: 'someone', team: [{ userId: 'someone', role: 'Founder', joinedAt: ago(9) }, { userId: 'me', role: 'Dev', joinedAt: ago(5) }] })];
  await open();
  expect(screen.queryByText('Plan the next sprint')).toBeNull(); expect(screen.getByText('Draft a project update')).toBeTruthy();
});
test('Workspace: someone who is not on the team gets a plain message and no actions', async () => {
  mockPath = `/workspace/${ID}`;
  store().projects = [project({ id: ID, ownerId: 'someone', team: [{ userId: 'someone', role: 'Founder', joinedAt: ago(9) }] })];
  await open(); expect(screen.getByText(/for people on its team/)).toBeTruthy(); expect(screen.queryByText('Draft a project update')).toBeNull();
});
test('a server problem is shown as a plain sentence with Try again', async () => {
  mockPath = '/'; mockAsk.mockResolvedValue({ ok: false, error: 'You have used the Copilot 60 times today.' });
  await open(); await fireEvent.press(screen.getByText('What should I work on next?'));
  await waitFor(() => expect(screen.getByText('You have used the Copilot 60 times today.')).toBeTruthy()); expect(screen.getByText('Try again')).toBeTruthy();
});
