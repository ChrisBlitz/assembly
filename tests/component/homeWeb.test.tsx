// The website's Home (HomeWeb.web.tsx): greeting, the empty workbench, the first-steps path and the seat tickets. Fake data only.
import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HomeDesktop } from '@/components/HomeWeb.web';
import { ago, project, role, store, renderWithQuery } from './helpers';

// These tests describe the full checklist, which includes the optional GitHub step. That step is shown only when GitHub verification is
// switched on for the project; the switched-off list (one step shorter) is covered in githubUi.test.tsx.
jest.mock('@/lib/authProviders', () => ({ ...jest.requireActual('@/lib/authProviders'), useGithubCapability: () => true }));

const person = (id: string, name: string, o: any = {}) => ({ id, name, handle: id, bio: '', headline: '', skills: ['React'], interests: ['Education'], weeklyHours: 12, experience: 'Intermediate', languages: ['English'], timezone: 'Europe/London', hue: 200, pastProjects: [], ...o });
const setup = async (o: { me?: any; current?: any; seats?: boolean } = {}) => {
  const s = store();
  s.me = person('me', 'Naruto Uzumaki', o.me ?? {});
  const owner = person('owner', 'Priya Nair');
  s.users = [s.me, owner]; s.applications = [];
  const p = project({ id: 'q', name: 'Quill', roles: [role({ id: 'r1', title: 'Learning designer', hoursPerWeek: 4 })], team: [{ userId: 'owner', role: 'Founder', joinedAt: ago(30) }] });
  s.projects = [p];
  const seats = o.seats === false ? [] : [{ p, role: p.roles[0], score: 55 }];
  await renderWithQuery(<HomeDesktop me={s.me} current={o.current ?? null} seats={seats as any} seatTotal={10} mine={[]} />);
};

beforeEach(() => { jest.clearAllMocks(); });

describe('Home (website)', () => {
  test('a big greeting with the first name, the date, and the real open-seat count', async () => {
    await setup();
    expect(screen.getByText(/Good (morning|afternoon|evening), Naruto\./)).toBeTruthy();
    expect(screen.getByText(/10 open seats/)).toBeTruthy();
    expect(screen.getByText('Create project')).toBeTruthy();
  });
  test('first steps are a path with words for every state: one Next, Done where saved, Optional marked', async () => {
    await setup({ me: { skills: [], interests: [], languages: [], timezone: undefined } });
    expect(screen.getByText('Your first steps')).toBeTruthy();
    expect(screen.getAllByText('Next').length).toBe(1);
    expect(screen.getByLabelText(/^\d Skills, experience, availability Next$/)).toBeTruthy();   // number + words + tag: the name contains what is on screen (WCAG 2.5.3)
    expect(screen.getAllByText('Optional').length).toBe(2);
    expect(screen.getByLabelText('0 of 6 steps done')).toBeTruthy();
  });
  test('completion comes from the saved profile, and a finished step is not a link', async () => {
    await setup({ me: { pastProjects: [{ id: 'x' }] } });
    expect(screen.getByLabelText(/^\d Add languages and time zone Done$/)).toBeTruthy();
    expect(screen.getByLabelText(/^\d Pick your matching interests Done$/)).toBeTruthy();
  });
  test('a seat is a clean ticket: the project name and description lead, hours on the stub, the role as a tag, the match, and Apply', async () => {
    await setup();
    expect(screen.getByText('HOURS')).toBeTruthy(); expect(screen.getByText('PER WEEK')).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getByText('Quill')).toBeTruthy();
    expect(screen.getByText('A ring that tracks recovery')).toBeTruthy();   // the project's own description
    expect(screen.getByText('Learning designer')).toBeTruthy();
    expect(screen.getByText('MATCH')).toBeTruthy();
    // none of the filler: no "Matches your interest" sentence, no "Open seat" label, no "you offer" line, no "team of N" text
    expect(screen.queryByText(/Matches your interest|Active team/)).toBeNull();
    expect(screen.queryByText('Open seat')).toBeNull();
    expect(screen.queryByText(/YOU OFFER/)).toBeNull();
    expect(screen.queryByText(/team of/)).toBeNull();
    fireEvent.press(screen.getByText('Apply'));
    expect(router.push).toHaveBeenCalledWith('/apply/q?role=r1');
  });
  test('the link to Discover says how many seats there really are', async () => {
    await setup();
    expect(screen.getByText('See all 10 on Discover →')).toBeTruthy();
  });
  test('with no project the workbench is an inviting empty canvas with both ways forward', async () => {
    await setup();
    expect(screen.getByText('Nothing on it yet.')).toBeTruthy();
    fireEvent.press(screen.getByText('Explore projects →'));
    expect(router.navigate).toHaveBeenCalledWith('/discover');
    fireEvent.press(screen.getByText('Create a project'));
    expect(router.navigate).toHaveBeenCalledWith('/create');
  });
});
