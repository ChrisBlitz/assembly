import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Apply from '@/app/apply/[id]';
import ApplicantDetails from '@/app/applicant/[id]';
import Requests from '@/app/requests';
import { ago, project, role, store, action, renderWithQuery } from './helpers';

jest.mock('@/lib/trust', () => ({
  ...jest.requireActual('@/lib/trust'),
  useTrust: () => ({ isLoading: false, vouches: [], claims: [], confirmations: [], contributions: [
    { id: 'c1', userId: 'bob', projectName: 'A', roleTitle: 'x', joinedAt: '2026-01-01', shipped: true, updatesCount: 3, tasksDone: 2 },
    { id: 'c2', userId: 'bob', projectName: 'B', roleTitle: 'x', joinedAt: '2026-02-01', shipped: true, updatesCount: 1, tasksDone: 1 },
    { id: 'c3', userId: 'bob', projectName: 'C', roleTitle: 'x', joinedAt: '2026-03-01', leftAt: '2026-03-20', shipped: false, updatesCount: 0, tasksDone: 0 },
    { id: 'c4', userId: 'bob', projectName: 'D', roleTitle: 'x', joinedAt: '2026-04-01', shipped: false, updatesCount: 0, tasksDone: 0 },
  ] }),
}));
const person = (id: string, name: string, o: any = {}) => ({ id, name, handle: id, bio: '', headline: '', skills: ['React'], interests: [], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], hue: 10, onboarded: true, ...o });
const route = (params: any) => { require('expo-router').useLocalSearchParams = () => params; };
const words = (n: number) => Array.from({ length: n }, (_, i) => 'w' + i).join(' ');
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

beforeEach(() => {
  jest.clearAllMocks();
  const s = store();
  s.me = person('me', 'Sam Lee'); s.users = [s.me, person('owner', 'Olive Owner'), person('bob', 'Bob Chen', { github: 'github.com/bobchen', figma: '@bobdesigns' })];
  s.projects = [project({ id: 'p1', roles: [role({ id: 'r1', title: 'Frontend Developer', hoursPerWeek: 6, skills: ['React'] })], sprintEndsOn: '2026-12-08', sprintDays: 21 })]; s.applications = [];
  route({ id: 'p1', role: 'r1' }); action('apply').mockResolvedValue(undefined);
});

describe('applying', () => {
  const week1 = () => screen.getByLabelText('Your first week');
  const cont = async () => fireEvent.press(screen.getByText('Continue'));
  const NOTE = 'I use study apps every day and would love to help build this one properly.';
  const CONTRIB = 'React screens and testing on Android devices.';
  const PLAN = 'Build the upload screen with drag and drop and open it for review';
  const toStep2 = async () => { await fireEvent.changeText(screen.getByLabelText('Why do you want to join?'), NOTE); await cont(); };
  const toStep3 = async () => { await toStep2(); await fireEvent.changeText(screen.getByLabelText('What can you contribute?'), CONTRIB); await cont(); };
  test('it is four steps: the introduction, what you bring (with hours), first week and work, then review', async () => {
    await render(<Apply />);
    expect(screen.getByText('Say hello')).toBeTruthy(); expect(screen.getByLabelText('Why do you want to join?')).toBeTruthy();
    await toStep2();
    expect(screen.getByText('What can you contribute? *')).toBeTruthy(); expect(screen.getByText('How many hours can you give each week? *')).toBeTruthy();
    expect(screen.getByText('8 h/week')).toBeTruthy();   // starts from the hours on their profile
    expect(screen.getByText(/This role asks for about 6 h/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('What can you contribute?'), CONTRIB); await cont();
    expect(screen.getByText('Your first week *')).toBeTruthy(); expect(screen.getByText('0 of 100 words')).toBeTruthy();
  });
  test('a real note is required: an empty or one-line note stops you on the first step, with the reason', async () => {
    await render(<Apply />); await cont(); expect(screen.getByText(/Tell Olive a little about why you want to join \(at least 40 characters\)/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Why do you want to join?'), 'I like it'); await cont(); expect(screen.getByText(/at least 40 characters/)).toBeTruthy(); expect(screen.queryByText('What you bring')).toBeNull();
  });
  test('what you bring needs at least one skill and a real contribution', async () => {
    store().me = { ...store().me, skills: ['React', 'Python'] }; await render(<Apply />); await toStep2();
    await fireEvent.press(screen.getByText('React'));                                   // un-pick the only highlighted skill
    await cont(); expect(screen.getByText('Pick at least one skill you would bring.')).toBeTruthy(); expect(screen.getByText(/Say what you could contribute \(at least 20 characters\)/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Python')); await fireEvent.changeText(screen.getByLabelText('What can you contribute?'), CONTRIB); await cont(); expect(screen.getByText('Your first week *')).toBeTruthy();
  });
  test('a thin first week is refused with a friendly reason', async () => {
    await render(<Apply />); await toStep3(); await fireEvent.changeText(week1(), 'Do stuff'); await fireEvent.press(screen.getByText('Review'));
    expect(screen.getByText(/Describe one small thing you could finish in your first week \(at least 8 words\)/)).toBeTruthy(); expect(action('apply')).not.toHaveBeenCalled();
  });
  test('over 100 words is refused and the count is shown', async () => {
    await render(<Apply />); await toStep3(); await fireEvent.changeText(week1(), words(104));
    expect(screen.getByText('104 of 100 words')).toBeTruthy(); await fireEvent.press(screen.getByText('Review')); expect(screen.getByText('That’s 104 words. The limit is 100.')).toBeTruthy();
  });
  test('there is no ghost-writer: the applicant writes their own note, contribution and first week', async () => {
    await render(<Apply />); expect(screen.queryByText('Write it for me')).toBeNull();
    await toStep2(); expect(screen.queryByText('Suggest from my profile')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('What can you contribute?'), CONTRIB); await cont(); expect(screen.queryByText('Help me write it')).toBeNull(); expect(screen.queryByText('Draft suggestion')).toBeNull();
  });
  test('fewer hours than the role asks for is allowed, and said plainly', async () => {
    store().me = { ...store().me, weeklyHours: 3 }; await render(<Apply />); await toStep2();
    expect(screen.getByText('3 h/week')).toBeTruthy(); expect(screen.getByText(/Fewer is fine if it’s honest/)).toBeTruthy();
  });
  test('an invalid link is refused inline; a valid one becomes a card that can be edited or removed', async () => {
    await render(<Apply />); await toStep3(); await fireEvent.changeText(week1(), PLAN);
    await fireEvent.changeText(screen.getByLabelText('Link address'), 'my-site'); await fireEvent.press(screen.getByText('Add'));
    expect(screen.getByText('That is not a full web address. Try https://your-site.com')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Link address'), 'github.com/sam'); await fireEvent.press(screen.getByText('Add'));
    expect(screen.getByText('GitHub')).toBeTruthy(); expect(screen.getByText('Link format checked')).toBeTruthy(); expect(screen.getByText('github.com/sam')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Edit link https://github.com/sam')); expect(screen.getByLabelText('Link address').props.value).toBe('github.com/sam'); expect(screen.queryByText('Link format checked')).toBeNull();
    await fireEvent.press(screen.getByText('Add')); await fireEvent.press(screen.getByLabelText('Remove link https://github.com/sam')); expect(screen.queryByText('GitHub')).toBeNull();
  });
  test('a link typed but not added yet is still included when you go to the review', async () => {
    await render(<Apply />); await toStep3(); await fireEvent.changeText(week1(), PLAN); await fireEvent.changeText(screen.getByLabelText('Link address'), 'mayaokafor.dev');
    await fireEvent.press(screen.getByText('Review')); expect(screen.getByText('mayaokafor.dev')).toBeTruthy();
  });
  test('the starting-point chips add a prompt to the note', async () => {
    await render(<Apply />); await fireEvent.press(screen.getByText('Something I have built')); expect(screen.getByLabelText('Why do you want to join?').props.value).toBe('Something I have built: ');
  });
  test('the review shows every answer with Edit links, and submitting sends them with the hours they chose', async () => {
    await render(<Apply />);
    await fireEvent.changeText(screen.getByLabelText('Why do you want to join?'), NOTE); await cont();
    await fireEvent.changeText(screen.getByLabelText('What can you contribute?'), CONTRIB);
    await fireEvent.press(screen.getByLabelText('Increase')); await cont();
    await fireEvent.changeText(week1(), PLAN); await fireEvent.press(screen.getByText('Review'));
    expect(screen.getByText('Review, then send')).toBeTruthy(); expect(screen.getByText(NOTE)).toBeTruthy();
    expect(screen.getByText(PLAN)).toBeTruthy(); expect(screen.getByText(CONTRIB)).toBeTruthy();
    expect(screen.getByText('9 h/week · meets the 6 h this role asks for')).toBeTruthy(); expect(screen.getByText(/48 hours to reply/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Edit Introduction')); expect(screen.getByLabelText('Why do you want to join?').props.value).toBe(NOTE);
    await cont(); await cont(); await fireEvent.press(screen.getByText('Review'));
    await fireEvent.press(screen.getByText('Send application'));
    await waitFor(() => expect(action('apply')).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1', roleId: 'r1', week1Proposal: PLAN, stakeHours: 9, contribution: CONTRIB })));
    await waitFor(() => expect(screen.getByText('Sent to Olive')).toBeTruthy());
  });
  test('a server refusal is shown plainly and the review stays', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); action('apply').mockRejectedValueOnce(new Error('Say how many hours a week you can give (1–80)'));
    await render(<Apply />); await toStep3(); await fireEvent.changeText(week1(), PLAN);
    await fireEvent.press(screen.getByText('Review')); await fireEvent.press(screen.getByText('Send application'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Couldn’t send application', expect.stringContaining('hours'))); expect(screen.getByText('Send application')).toBeTruthy(); alert.mockRestore();
  });
});

describe('the creator\'s review', () => {
  const app = (o: any = {}) => ({ id: 'a1', projectId: 'p1', roleId: 'r1', applicantId: 'bob', message: '', status: 'pending', stage: 'applied', createdAt: hoursAgo(10), highlightedSkills: [], highlightedWork: [], week1Proposal: 'Ship the upload screen', stakeAgreedHours: 6, ...o });
  const asOwner = () => { store().me = person('owner', 'Olive Owner'); store().users = [store().me, person('bob', 'Bob Chen', { github: 'github.com/bobchen', figma: '@bobdesigns' })]; };
  test('shows the proof-of-work card, the Week 1 deliverable with the agreed hours, and how long they have to answer', async () => {
    asOwner(); store().applications = [app()]; route({ id: 'a1' });
    await renderWithQuery(<ApplicantDetails />);
    expect(screen.getByText('Proof of work')).toBeTruthy(); expect(screen.getByText('2')).toBeTruthy(); expect(screen.getByText('Sprints completed')).toBeTruthy();
    expect(screen.getByText('67%')).toBeTruthy(); expect(screen.getByText('Completion rate')).toBeTruthy();   // 2 finished of 3 closed; the one still running is not counted
    expect(screen.getByText('bobchen')).toBeTruthy(); expect(screen.getByText('@bobdesigns')).toBeTruthy();
    expect(screen.getByText('Their first week')).toBeTruthy(); expect(screen.getByText('Ship the upload screen')).toBeTruthy(); expect(screen.getByText('6 h/week · meets the 6 h this role asks for')).toBeTruthy();
    expect(screen.getByText(/Expires in 37h/)).toBeTruthy(); expect(screen.queryByText('Why they want to join')).toBeNull();
  });
  test('an older application without a proposal shows no empty section and no clock once decided', async () => {
    asOwner(); store().applications = [app({ week1Proposal: '', stakeAgreedHours: undefined, status: 'declined', message: 'hello there friend' })]; route({ id: 'a1' });
    await renderWithQuery(<ApplicantDetails />);
    expect(screen.queryByText('Their first week')).toBeNull(); expect(screen.queryByText(/Expires in/)).toBeNull(); expect(screen.getByText('Why they want to join')).toBeTruthy();
  });
  test('the queue groups applicants by role, shows who is closest to expiring, and marks the ones you sent', async () => {
    store().me = person('owner', 'Olive Owner');
    store().users = [store().me, person('bob', 'Bob Chen'), person('cy', 'Cy Park'), person('me', 'Sam Lee')];
    store().projects = [project({ id: 'p1', name: 'StudyMate', ownerId: 'owner', roles: [role({ id: 'r1', title: 'Frontend Developer' }), role({ id: 'r2', title: 'Backend Developer' })] }), project({ id: 'p2', name: 'Other', ownerId: 'me', roles: [role({ id: 'r9', title: 'Designer' })] })];
    store().applications = [app({ id: 'a1', applicantId: 'bob', createdAt: hoursAgo(5) }), app({ id: 'a2', applicantId: 'cy', roleId: 'r1', createdAt: hoursAgo(40) }), app({ id: 'a3', applicantId: 'cy', roleId: 'r2', createdAt: hoursAgo(2) }), app({ id: 'a4', projectId: 'p2', roleId: 'r9', applicantId: 'owner', createdAt: hoursAgo(3) })];
    await render(<Requests />);
    expect(screen.getByText('Frontend Developer · StudyMate')).toBeTruthy(); expect(screen.getByText('Backend Developer · StudyMate')).toBeTruthy();
    for (const t of ['Expires in 7h', 'Expires in 42h', 'Expires in 45h', 'Expires in 44h']) expect(screen.getByText(t)).toBeTruthy();   // 40h, 5h, 2h and (yours) 3h old, rounded down so it is never too generous
    expect(screen.getAllByText(/Bob Chen|Cy Park/).map((n) => n.props.children)).toEqual(['Cy Park', 'Cy Park', 'Bob Chen']);   // Backend first, then Frontend with the oldest (40h) above the newest (5h)
    expect(screen.getByText('Sent by you')).toBeTruthy(); expect(screen.getAllByText('Week 1: Ship the upload screen').length).toBe(3);
  });
});
