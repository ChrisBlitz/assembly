import React from 'react';
import { Platform } from 'react-native';
import * as toastLib from '@/lib/toast';
import EditProfile from '@/app/edit-profile';
import ApplicantDetails from '@/app/applicant/[id]';
import { project, role, store, renderWithQuery } from './helpers';

// The root layout already shows toasts on every screen. In a browser a second ToastHost on the same page
// shows each message twice, so these two screens add their own only on phones (native modals).
const person = (id: string, name: string) => ({ id, name, handle: id, bio: '', headline: '', skills: ['React'], interests: [], languages: [], hue: 200, university: '', degree: '', weeklyHours: 8, experience: 'I', github: '', figma: '' });
const hosts = () => (jest.spyOn(toastLib, 'subscribeToasts') as jest.SpyInstance);
const setOS = (os: 'web' | 'ios') => jest.replaceProperty(Platform, 'OS', os);

beforeEach(() => {
  jest.restoreAllMocks();
  const s = store(); s.me = person('owner', 'Olive Owner'); s.users = [s.me, person('bob', 'Bob Chen')];
  s.projects = [project({ id: 'p1', roles: [role({ id: 'r1' })] })];
  s.applications = [{ id: 'a1', projectId: 'p1', roleId: 'r1', applicantId: 'bob', message: '', status: 'pending', stage: 'applied', createdAt: new Date().toISOString(), highlightedSkills: [], highlightedWork: [] } as any];
  require('expo-router').useLocalSearchParams = () => ({ id: 'a1' });
});

describe('toast hosts', () => {
  test.each([['Edit profile', EditProfile], ['Applicant review', ApplicantDetails]] as const)('%s adds no second toast host on the web', async (_n, Screen) => {
    setOS('web'); const spy = hosts();
    await renderWithQuery(<Screen />);
    expect(spy).not.toHaveBeenCalled();
  });
  test.each([['Edit profile', EditProfile], ['Applicant review', ApplicantDetails]] as const)('%s keeps its own toast host on phones', async (_n, Screen) => {
    setOS('ios'); const spy = hosts();
    await renderWithQuery(<Screen />);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
