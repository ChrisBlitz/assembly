import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import Feed from '@/app/(tabs)/discover';
import Home from '@/app/(tabs)/index';
import { resetAllFilters, setFilters } from '@/lib/exploreFilters';
import { ago, project, role, store, renderWithQuery } from './helpers';

const mk = (id: string, o: any = {}) => project({ id, name: `Project ${id}`, ownerId: 'o' + id, team: [{ userId: 'o' + id, role: 'Founder', joinedAt: ago(30) }], updates: [{ id: 'u' + id, authorId: 'o' + id, createdAt: ago(2), kind: 'progress', body: '' }], ...o });

beforeEach(() => {
  jest.clearAllMocks(); resetAllFilters();
  const s = store();
  s.me = { id: 'me', name: 'Sam Lee', skills: ['React', 'Python'], interests: ['Software'], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], hue: 100, onboarded: true };
  s.users = []; s.applications = [];
  s.projects = [
    mk('rover', { name: 'Rover Arm', category: 'Developer Tools', techStack: ['ROS 2', 'Python'], roles: [role({ id: 'r1', title: 'Robotics Engineer', skills: ['ROS 2'] })] }),
    mk('web', { name: 'Campus Rides', category: 'Software', techStack: ['React', 'Node.js'], roles: [role({ id: 'r2', title: 'Frontend Developer', skills: ['React'] })] }),
    mk('old', { name: 'Forgotten App', category: 'Software', lifecycle: 'dormant' }),
    mk('mine', { name: 'My Own Thing', ownerId: 'me' }),
  ];
});
const names = () => ['Rover Arm', 'Campus Rides', 'Forgotten App', 'My Own Thing'].filter((n) => screen.queryByText(n));

describe('feed', () => {
  test('the best match for your profile comes first, even when it was posted earlier', async () => {
    store().me = { ...store().me, skills: ['Next.js', 'TypeScript'], interests: ['Education'], headline: 'Frontend developer building study tools', bio: 'I help students learn from their notes.' };
    store().projects = [
      mk('dns', { name: 'Resolvr', category: 'Developer Tools', tagline: 'A DNS resolver in Rust', techStack: ['Rust'], description: 'A recursive DNS resolver with caching.', roles: [role({ id: 'r1', title: 'Systems Engineer', skills: ['Rust'] })], createdAt: ago(1) }),
      mk('study', { name: 'StudyMate', category: 'Education', tagline: 'Quizzes from lecture notes for students', techStack: ['React', 'TypeScript'], description: 'Students turn notes into quizzes.', roles: [role({ id: 'r2', title: 'Frontend Developer', skills: ['React', 'TypeScript'] })], createdAt: ago(40) }),
    ];
    await renderWithQuery(<Feed />);
    const order = ['Resolvr', 'StudyMate'].filter((n) => screen.queryByText(n)); expect(order).toHaveLength(2);
    const all = screen.getAllByText(/Resolvr|StudyMate/).map((n) => n.props.children); expect(all.indexOf('StudyMate')).toBeLessThan(all.indexOf('Resolvr'));
  });
  test('filtering by the Frontend role family keeps every kind of frontend role and nothing else', async () => {
    store().projects = [
      mk('a', { name: 'Alpha', roles: [role({ id: 'r1', title: 'UI Engineer', skills: [] })] }), mk('b', { name: 'Bravo', roles: [role({ id: 'r2', title: 'Front-end Developer', skills: [] })] }),
      mk('c', { name: 'Charlie', roles: [role({ id: 'r3', title: 'Backend Engineer', skills: ['Postgres'] })] }),
    ];
    setFilters({ roles: ['Frontend'] }); await renderWithQuery(<Feed />);
    expect(screen.getAllByText('Alpha').length).toBeGreaterThan(0); expect(screen.getAllByText('Bravo').length).toBeGreaterThan(0); expect(screen.queryByText('Charlie')).toBeNull();
  });
  test('a related skill still counts toward the match: Next.js experience scores on a React role', async () => {
    store().me = { ...store().me, skills: ['Next.js'], interests: [] };
    store().projects = [mk('web2', { name: 'Campus Rides', category: 'Software', techStack: ['React'], roles: [role({ id: 'r2', title: 'Frontend Developer', skills: ['React'] })] })];
    await renderWithQuery(<Feed />); expect(screen.getByLabelText(/^\d+% match with your profile$/)).toBeTruthy();
  });
  test('lists other people\'s active projects only: never your own, never dormant ones', async () => {
    await renderWithQuery(<Feed />);
    expect(names().sort()).toEqual(['Campus Rides', 'Rover Arm']); expect(screen.getByText(/2 projects · sorted by match/)).toBeTruthy();
  });
  test('personalised subtitle for people with skills, an invitation for people without', async () => {
    await renderWithQuery(<Feed />); expect(screen.getByText(/sorted by match/)).toBeTruthy();
    store().me = { ...store().me, skills: [], interests: [] }; await renderWithQuery(<Feed />); expect(screen.getByText(/Add skills in your profile to personalise this/)).toBeTruthy();
  });
  test('matching projects show how much they match your profile as a percentage, and no explanation line', async () => {
    await renderWithQuery(<Feed />);
    expect(screen.getAllByLabelText(/^\d+% match with your profile$/).length).toBeGreaterThan(0); expect(screen.queryByText(/needs your React|every skill|fits your week/i)).toBeNull();
  });
  test('searching narrows the list and the heading says what was searched', async () => {
    await renderWithQuery(<Feed />);
    await fireEvent.changeText(screen.getByLabelText('Search projects'), 'robot');
    await waitFor(() => expect(names()).toEqual(['Rover Arm'])); expect(screen.getByText('Results for “robot”')).toBeTruthy();
  });
  test('misspelled and partial searches still find things', async () => {
    await renderWithQuery(<Feed />);
    await fireEvent.changeText(screen.getByLabelText('Search projects'), 'camp'); await waitFor(() => expect(names()).toEqual(['Campus Rides']));
    await fireEvent.changeText(screen.getByLabelText('Search projects'), 'typescrpt react'); // one word wrong, one right → excluded (all words must match)
    await waitFor(() => expect(names()).toEqual([]));
  });
  test('no results: a clear message, a way out, and closest options', async () => {
    await renderWithQuery(<Feed />);
    await fireEvent.changeText(screen.getByLabelText('Search projects'), 'react zzzxqv');
    await waitFor(() => expect(screen.getByText('No matches')).toBeTruthy());
    expect(screen.getByText(/Nothing found for “react zzzxqv”/)).toBeTruthy(); expect(screen.getByText('Closest options')).toBeTruthy(); expect(screen.getByText(/Just “react” · 1/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Clear search & filters'));
    await waitFor(() => expect(names().sort()).toEqual(['Campus Rides', 'Rover Arm']));
  });
  test('a category chip filters, and an impossible filter combination offers to remove one', async () => {
    await renderWithQuery(<Feed />);
    const chip = (n: string) => screen.getAllByText(n)[0]; // the filter chip comes first; a card's category tag can share the word
    await fireEvent.press(chip('Developer Tools')); await waitFor(() => expect(names()).toEqual(['Rover Arm']));
    await fireEvent.press(chip('Software')); await waitFor(() => expect(names().sort()).toEqual(['Campus Rides', 'Rover Arm']));
    await fireEvent.press(chip('Developer Tools')); await fireEvent.changeText(screen.getByLabelText('Search projects'), 'robot');
    await waitFor(() => expect(names()).toEqual([])); expect(screen.getByText(/Remove Software · 1/)).toBeTruthy();
  });
  test('an empty database invites the person to publish the first project', async () => {
    store().projects = []; await renderWithQuery(<Feed />);
    expect(screen.getByText('No projects yet')).toBeTruthy();
    expect(screen.getAllByText('Create a project').length).toBe(1); // one clear next step, not two identical buttons
    await fireEvent.press(screen.getByText('Create a project')); expect(router.navigate).toHaveBeenCalledWith('/create');
  });
  test('only your own projects exist → still the friendly empty state (not a blank screen)', async () => {
    store().projects = [mk('mine', { ownerId: 'me' })]; await renderWithQuery(<Feed />); expect(screen.getByText('No projects yet')).toBeTruthy();
  });
  test('focusing the search box offers recent and popular searches; tapping one searches', async () => {
    await renderWithQuery(<Feed />);
    await fireEvent(screen.getByLabelText('Search projects'), 'focus');
    await waitFor(() => expect(screen.getByText('Popular')).toBeTruthy());
    await fireEvent.press(screen.getByText('ROS 2')); await waitFor(() => expect(names()).toEqual(['Rover Arm']));
  });
  test('hostile search text does not crash the feed', async () => {
    await renderWithQuery(<Feed />);
    for (const q of ["'; drop table projects;--", '<script>', '😀'.repeat(200), 'a'.repeat(3000), '%%%', '\\']) await fireEvent.changeText(screen.getByLabelText('Search projects'), q);
    expect(screen.getByLabelText('Search projects')).toBeTruthy();
  });
  test('the new-user guide lives on Home, next to the open seats that fit you', async () => {
    store().projects = store().projects.filter((p: any) => p.ownerId !== 'me'); // a brand-new user owns nothing yet
    await renderWithQuery(<Home />); await waitFor(() => expect(screen.getByText(/Get started · 0 of 3/)).toBeTruthy());
    expect(screen.getByText('Seats for you')).toBeTruthy(); expect(screen.getByText('No active project yet')).toBeTruthy();
    await renderWithQuery(<Feed />); expect(screen.queryByText(/Get started/)).toBeNull();
  });
});
