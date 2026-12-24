import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { CopilotStudio } from '@/components/CopilotStudio';
import { action, renderWithQuery, store } from './helpers';

// "Create with Copilot": conversation + live project document. The Copilot server is mocked; createProject is the real store action (mocked).
const mockTurn = jest.fn(); const mockSection = jest.fn();
jest.mock('@/lib/copilotDraft', () => ({ ...jest.requireActual('@/lib/copilotDraft'), copilotTurn: (...a: any[]) => mockTurn(...a), copilotSection: (...a: any[]) => mockSection(...a) }));
const { emptyDraft } = jest.requireActual('@/lib/copilotDraft');
const FULL = {
  ...emptyDraft(), name: 'StudyMate', tagline: 'Turns lecture notes into quizzes that adapt to what you get wrong', category: 'Education',
  problem_and_solution: 'Students spend hours rewriting notes into flashcards and still study the wrong things. StudyMate turns notes into quizzes.', audience: 'First-year students',
  in_v1: ['Upload a PDF of notes', 'Get five questions back'], out_of_scope: ['Teacher accounts', 'Mobile app'], tech: ['React', 'Python'],
  roles: [{ title: 'Backend Engineer', skills: ['Python'], hours_per_week: 6, why: 'Owns the quiz API and the PDF parsing' }], roadmap_weeks: 6,
  milestones: [{ title: 'Upload and parse notes', goal: 'A PDF becomes text', start_week: 1, end_week: 2, tasks: [{ title: 'Build the upload screen', done_when: 'A PDF uploads' }] }],
};
const toDoc = () => fireEvent.press(screen.getByText(/^Project/));          // phones: the document is the second tab
const toChat = () => fireEvent.press(screen.getByText('Conversation'));
beforeEach(async () => {
  jest.clearAllMocks(); await AsyncStorage.clear();
  store().me = { id: 'me', name: 'Sam Lee', skills: [], interests: [], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], country: 'India', hue: 100, onboarded: true };
  action('createProject').mockResolvedValue({ id: 'new1', name: 'StudyMate', roleCount: 1, milestoneCount: 1 });
});

test('it opens with one question; answering sends the conversation and the current draft, and the document fills in', async () => {
  mockTurn.mockResolvedValue({ ok: true, data: { reply: 'Nice. Who has this problem most?', suggestions: ['First-year students', 'You decide'], draft: { ...emptyDraft(), name: 'StudyMate', tagline: 'Turns lecture notes into quizzes for students' }, ready: false, still_needed: [] } });
  await renderWithQuery(<CopilotStudio />);
  expect(screen.getByText(/What are you hoping to create\?/)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Message to Copilot'), 'A quiz app from lecture notes');
  await fireEvent.press(screen.getByLabelText('Send'));
  await waitFor(() => expect(screen.getByText('Nice. Who has this problem most?')).toBeTruthy());
  const [messages, draft] = mockTurn.mock.calls[0];
  expect(messages.at(-1)).toEqual({ role: 'user', text: 'A quiz app from lecture notes' }); expect(draft.name).toBe('');
  await toDoc(); expect(screen.getByDisplayValue('StudyMate')).toBeTruthy();               // the live document
  await toChat(); await fireEvent.press(screen.getByLabelText('Answer: You decide'));        // a quick reply sends as an answer
  await waitFor(() => expect(mockTurn).toHaveBeenCalledTimes(2));
  expect(mockTurn.mock.calls[1][0].at(-1)).toEqual({ role: 'user', text: 'You decide' });
});
test('hand edits are sent back to Copilot on the next turn (they are kept, not overwritten)', async () => {
  mockTurn.mockResolvedValueOnce({ ok: true, data: { reply: 'Got it.', suggestions: [], draft: { ...emptyDraft(), name: 'StudyMate' }, ready: false, still_needed: [] } })
    .mockResolvedValueOnce({ ok: true, data: { reply: 'Ok.', suggestions: [], draft: { ...emptyDraft(), name: 'Study Buddy' }, ready: false, still_needed: [] } });
  await renderWithQuery(<CopilotStudio />);
  await fireEvent.changeText(screen.getByLabelText('Message to Copilot'), 'A quiz app'); await fireEvent.press(screen.getByLabelText('Send'));
  await waitFor(() => screen.getByText('Got it.'));
  await toDoc(); await fireEvent.changeText(screen.getByLabelText('Project name'), 'Study Buddy');
  await toChat(); await fireEvent.changeText(screen.getByLabelText('Message to Copilot'), 'for medical students'); await fireEvent.press(screen.getByLabelText('Send'));
  await waitFor(() => expect(mockTurn).toHaveBeenCalledTimes(2));
  expect(mockTurn.mock.calls[1][1].name).toBe('Study Buddy');
});
test('rewriting one section asks for just that section, with the note', async () => {
  mockTurn.mockResolvedValue({ ok: true, data: { reply: 'Here it is.', suggestions: [], draft: FULL, ready: true, still_needed: [] } });
  mockSection.mockResolvedValue({ ok: true, data: { draft: { ...FULL, tagline: 'A shorter, sharper pitch for the StudyMate project page' } } });
  await renderWithQuery(<CopilotStudio />);
  await fireEvent.changeText(screen.getByLabelText('Message to Copilot'), 'quiz app'); await fireEvent.press(screen.getByLabelText('Send'));
  await waitFor(() => screen.getByText('Here it is.'));
  await toDoc(); await fireEvent.press(screen.getByLabelText('Ask Copilot to rewrite Name and pitch'));
  await fireEvent.changeText(screen.getByLabelText('How should Name and pitch change'), 'shorter');
  await fireEvent.press(screen.getByText('Rewrite it'));
  await waitFor(() => expect(mockSection).toHaveBeenCalledWith(expect.objectContaining({ name: 'StudyMate' }), 'tagline', 'shorter'));
  await waitFor(() => expect(screen.getByDisplayValue('A shorter, sharper pitch for the StudyMate project page')).toBeTruthy());
  expect(screen.getByDisplayValue('StudyMate')).toBeTruthy();               // the rest is unchanged
});
test('review lists what is missing and will not create until it is complete', async () => {
  mockTurn.mockResolvedValue({ ok: true, data: { reply: 'Ok.', suggestions: [], draft: { ...FULL, roles: [] }, ready: false, still_needed: [] } });
  await renderWithQuery(<CopilotStudio />);
  await fireEvent.changeText(screen.getByLabelText('Message to Copilot'), 'quiz app'); await fireEvent.press(screen.getByLabelText('Send'));
  await waitFor(() => screen.getByText('Ok.'));
  await toDoc(); await fireEvent.press(screen.getByText('Review'));
  expect(screen.getByText('Still needed before it can be created')).toBeTruthy(); expect(screen.getByText('• at least one role you need')).toBeTruthy();
  await fireEvent.press(screen.getByText('Create project'));
  expect(action('createProject')).not.toHaveBeenCalled();
});
test('creating uses the existing createProject with the draft mapped to project fields, then opens the new project and clears the draft', async () => {
  mockTurn.mockResolvedValue({ ok: true, data: { reply: 'Ready.', suggestions: [], draft: FULL, ready: true, still_needed: [] } });
  await renderWithQuery(<CopilotStudio />);
  await fireEvent.changeText(screen.getByLabelText('Message to Copilot'), 'quiz app'); await fireEvent.press(screen.getByLabelText('Send'));
  await waitFor(() => screen.getByText('Ready.'));
  await toDoc(); await fireEvent.press(screen.getByText('Review and create'));
  await fireEvent.press(screen.getByText('Create project'));
  await waitFor(() => expect(action('createProject')).toHaveBeenCalled());
  const input = action('createProject').mock.calls[0][0];
  expect(input).toMatchObject({ name: 'StudyMate', category: 'Education', stage: 'idea', techStack: ['React', 'Python'], mvpIn: '- Upload a PDF of notes\n- Get five questions back', roadmapWeeks: 6 });
  expect(input.description).toMatch(/Who it’s for: First-year students/);
  expect(input.roles[0]).toMatchObject({ title: 'Backend Engineer', skills: ['Python'], hoursPerWeek: 6 });
  expect(input.milestones[0]).toMatchObject({ title: 'Upload and parse notes', startWeek: 1, endWeek: 2, tasks: ['Build the upload screen'] });
  expect(input.draft).toBeUndefined();                                     // published, not a draft
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/project/new1'));
  expect(await AsyncStorage.getItem('assembly.copilot.create.v1.me')).toBeNull();
});
test('if Copilot fails, the message and the draft are kept and "Try again" re-sends without duplicating', async () => {
  mockTurn.mockResolvedValueOnce({ ok: false, error: 'The Copilot is busy right now. Try again in a minute.' })
    .mockResolvedValueOnce({ ok: true, data: { reply: 'Back now.', suggestions: [], draft: emptyDraft(), ready: false, still_needed: [] } });
  await renderWithQuery(<CopilotStudio />);
  await fireEvent.changeText(screen.getByLabelText('Message to Copilot'), 'quiz app'); await fireEvent.press(screen.getByLabelText('Send'));
  await waitFor(() => screen.getByText('The Copilot is busy right now. Try again in a minute.'));
  expect(screen.getByText('quiz app')).toBeTruthy();
  await fireEvent.press(screen.getByText('Try again'));
  await waitFor(() => screen.getByText('Back now.'));
  expect(mockTurn.mock.calls[1][0].filter((m: any) => m.text === 'quiz app')).toHaveLength(1);
});
test('an unfinished conversation is restored after a refresh', async () => {
  await AsyncStorage.setItem('assembly.copilot.create.v1.me', JSON.stringify({ v: 1, at: Date.now(), messages: [{ role: 'assistant', text: 'Earlier question?' }, { role: 'user', text: 'Earlier answer' }], draft: { ...emptyDraft(), name: 'Kept Name' }, suggestions: [] }));
  await renderWithQuery(<CopilotStudio />);
  await waitFor(() => expect(screen.getByText('Earlier answer')).toBeTruthy());
  await toDoc(); expect(screen.getByDisplayValue('Kept Name')).toBeTruthy();
});

test('the reply appears word by word while Copilot writes, then the finished reply replaces it', async () => {
  let release: (v: any) => void = () => {};
  mockTurn.mockImplementation((_m: any, _d: any, onText: (t: string) => void) => { onText('Nice. Who has'); onText('Nice. Who has this problem most?'); return new Promise((res) => { release = res; }); });
  await renderWithQuery(<CopilotStudio />);
  await fireEvent.changeText(screen.getByLabelText('Message to Copilot'), 'quiz app'); await fireEvent.press(screen.getByLabelText('Send'));
  await waitFor(() => expect(screen.getByText('Nice. Who has this problem most?')).toBeTruthy());
  expect(screen.getByText('Updating your project…')).toBeTruthy();
  release({ ok: true, data: { reply: 'Nice. Who has this problem most?', suggestions: [], draft: emptyDraft(), ready: false, still_needed: [] } });
  await waitFor(() => expect(screen.queryByText('Updating your project…')).toBeNull());
  expect(screen.getAllByText('Nice. Who has this problem most?')).toHaveLength(1);            // not shown twice
});
