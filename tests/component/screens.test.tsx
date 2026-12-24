import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import SignIn from '@/app/(auth)/sign-in';
import Onboarding from '@/app/onboarding';
import { supabase } from '@/lib/supabase';
import { ago, project, role, store, action } from './helpers';

const authMock = () => require('@/lib/auth').auth;
const type = async (placeholder: string, text: string) => fireEvent.changeText(screen.getByPlaceholderText(placeholder), text);

// ───────── Sign-in / sign-up (QA section 1) ─────────
describe('sign-up and log-in form', () => {
  beforeEach(() => { jest.clearAllMocks(); Object.assign(authMock(), { signIn: jest.fn(async () => ({ ok: true })), signUp: jest.fn(async () => ({ ok: true })), requestPasswordReset: jest.fn(async () => ({ ok: true })) }); });

  test('missing required fields are explained, and nothing is sent', async () => {
    await render(<SignIn />);
    await fireEvent.press(screen.getByText('Create Account'));
    expect(screen.getByText('Enter your name.')).toBeTruthy(); expect(screen.getByText('Enter a valid email address.')).toBeTruthy(); expect(screen.getByText('Use at least 6 characters.')).toBeTruthy();
    expect(authMock().signUp).not.toHaveBeenCalled();
  });
  test.each(['plainaddress', '@no-local.com', 'no-at.com', 'two@@at.com', 'spaces in@mail.com', 'a@b', 'a@b.', ''])('invalid email "%s" is rejected before reaching the server', async (bad) => {
    await render(<SignIn />);
    await type('Full name', 'Sam Lee'); await type('Email', bad); await type('Password', 'secret1');
    await fireEvent.press(screen.getByText('Create Account'));
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy(); expect(authMock().signUp).not.toHaveBeenCalled();
  });
  test('a too-short password is rejected', async () => {
    await render(<SignIn />); await type('Full name', 'Sam'); await type('Email', 'sam@x.co'); await type('Password', '12345');
    await fireEvent.press(screen.getByText('Create Account')); expect(screen.getByText('Use at least 6 characters.')).toBeTruthy(); expect(authMock().signUp).not.toHaveBeenCalled();
  });
  test('valid details are sent once, with the name and a trimmed-friendly email', async () => {
    await render(<SignIn />); await type('Full name', 'Sam Lee'); await type('Email', 'sam@x.co'); await type('Password', 'secret1');
    await fireEvent.press(screen.getByText('Create Account'));
    await waitFor(() => expect(authMock().signUp).toHaveBeenCalledWith('Sam Lee', 'sam@x.co', 'secret1')); expect(authMock().signUp).toHaveBeenCalledTimes(1);
  });
  test('a duplicate email or wrong password shows the server\'s friendly message', async () => {
    authMock().signUp.mockResolvedValueOnce({ ok: false, message: 'An account with this email already exists. Try signing in.' });
    await render(<SignIn />); await type('Full name', 'Sam'); await type('Email', 'sam@x.co'); await type('Password', 'secret1');
    await fireEvent.press(screen.getByText('Create Account')); await waitFor(() => expect(screen.getByText(/already exists/)).toBeTruthy());
  });
  test('email confirmation: the user is told to check their inbox and switched to log-in', async () => {
    authMock().signUp.mockResolvedValueOnce({ ok: true, needsConfirmation: true });
    await render(<SignIn />); await type('Full name', 'Sam'); await type('Email', 'sam@x.co'); await type('Password', 'secret1');
    await fireEvent.press(screen.getByText('Create Account')); await waitFor(() => expect(screen.getByText(/Check your inbox/)).toBeTruthy()); expect(screen.getByText('Log In')).toBeTruthy();
  });
  test('"Forgot password?" needs an email first, then sends a reset link back into the app', async () => {
    require('expo-router').useLocalSearchParams = () => ({ mode: 'in' });
    await render(<SignIn />);
    await fireEvent.press(screen.getByText('Forgot password?')); expect(screen.getByText(/Enter your email above/)).toBeTruthy(); expect(authMock().requestPasswordReset).not.toHaveBeenCalled();
    await type('Email', 'sam@x.co'); await fireEvent.press(screen.getByText('Forgot password?'));
    await waitFor(() => expect(authMock().requestPasswordReset).toHaveBeenCalledWith('sam@x.co', 'assembly://reset-password'));
    await waitFor(() => expect(screen.getByText(/reset link is on its way/)).toBeTruthy());
  });
});

// ───────── Onboarding (QA section 2) ─────────
describe('onboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const s = store();
    s.me = { id: 'me', name: 'Sam Lee', skills: [], interests: [], weeklyHours: 5, experience: 'Any', languages: [], hue: 100, onboarded: false };
    s.users = []; s.applications = [];
    s.projects = [project({ id: 'a', name: 'Vision Lab', category: 'AI / ML', experience: 'Beginner', roles: [role({ id: 'a1', title: 'ML Intern', skills: ['Python'], hoursPerWeek: 5 })], ownerId: 'o1', team: [{ userId: 'o1', role: 'Founder', joinedAt: ago(40) }], updates: [{ id: 'u', authorId: 'o1', createdAt: ago(2), kind: 'progress', body: '' }] })];
  });

  test('step 1: welcoming copy, no experience needed, and "not sure" is allowed', async () => {
    await render(<Onboarding />);
    expect(screen.getByText('What do you want to build?')).toBeTruthy(); expect(screen.getByText(/don’t need experience collaborating/)).toBeTruthy(); expect(screen.getByText('Not sure yet — continue')).toBeTruthy();
    await fireEvent.press(screen.getByText('AI / ML')); expect(screen.getByText('Continue')).toBeTruthy();
  });
  const chooseAndContinue = async () => {
    await fireEvent.press(screen.getByText('AI / ML')); await fireEvent.press(screen.getByText('Just starting')); await fireEvent.press(screen.getByText('Continue'));
  };
  test('step 2 offers skills grouped by area; hours default to a small honest number; skipping skills is allowed', async () => {
    await render(<Onboarding />); await chooseAndContinue();
    expect(screen.getByText('What can you do?')).toBeTruthy(); expect(screen.getByText('Skip and find my projects')).toBeTruthy(); expect(screen.getByText(/No skills yet\? That’s fine/)).toBeTruthy();
    for (const g of ['WEB', 'MOBILE', 'DATA & AI', 'SYSTEMS', 'DESIGN']) expect(screen.getByText(new RegExp(g, 'i'))).toBeTruthy();
    await fireEvent.press(screen.getByText('Python')); expect(screen.getByText('Find my projects')).toBeTruthy();
  });
  test('the answers are saved on the profile, and the person is NOT marked onboarded yet', async () => {
    await render(<Onboarding />); await chooseAndContinue();
    await fireEvent.press(screen.getByText('Python')); await fireEvent.press(screen.getByText('8h')); await fireEvent.press(screen.getByText('Find my projects'));
    await waitFor(() => expect(action('updateMe')).toHaveBeenCalledTimes(1));
    const saved = action('updateMe').mock.calls[0][0];
    expect(saved).toEqual(expect.objectContaining({ interests: ['AI / ML'], skills: ['Python'], experience: 'Beginner', weeklyHours: 8, languages: ['English'] }));
    expect(saved.onboarded).toBeUndefined();
  });
  test('the results screen shows an honest count and a specific role to apply for, with the reason', async () => {
    await render(<Onboarding />); await chooseAndContinue(); await fireEvent.press(screen.getByText('Skip and find my projects'));
    await waitFor(() => expect(screen.getByText(/A project for you, Sam\./)).toBeTruthy());   // one candidate → not "Three projects"
    expect(screen.getByText('Vision Lab')).toBeTruthy(); expect(screen.getByText('Why this fits you')).toBeTruthy(); expect(screen.getByText(/ML Intern · 5h\/week/)).toBeTruthy();
    expect(screen.getByText('Apply')).toBeTruthy(); expect(screen.getByText('View')).toBeTruthy(); expect(screen.getByText('Or start your own project')).toBeTruthy();
  });
  test('Apply finishes onboarding, records the activation event and lands on that role\'s application', async () => {
    jest.useFakeTimers();
    await render(<Onboarding />); await chooseAndContinue(); await fireEvent.press(screen.getByText('Skip and find my projects'));
    await waitFor(() => expect(screen.getByText('Apply')).toBeTruthy());
    await fireEvent.press(screen.getByText('Apply'));
    await waitFor(() => expect(action('updateMe')).toHaveBeenCalledWith({ onboarded: true }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    jest.advanceTimersByTime(400); expect(router.push).toHaveBeenCalledWith('/apply/a?role=a1');
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('record_activation', { p_event: 'onboarding_completed' }));
    jest.useRealTimers();
  });
  test('with no matching projects the person still gets a clear next step', async () => {
    store().projects = [];
    await render(<Onboarding />); await chooseAndContinue(); await fireEvent.press(screen.getByText('Skip and find my projects'));
    await waitFor(() => expect(screen.getByText(/You’re all set, Sam\./)).toBeTruthy()); expect(screen.getAllByText(/start your own project/i).length).toBe(2); expect(screen.getByText('Browse all projects')).toBeTruthy();
  });
  test('a failed save shows the problem and keeps the person on the step instead of losing their answers', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    action('updateMe').mockRejectedValueOnce(new Error('Can’t reach the server. Check your connection and try again.'));
    await render(<Onboarding />); await chooseAndContinue(); await fireEvent.press(screen.getByText('Python')); await fireEvent.press(screen.getByText('Find my projects'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Couldn’t save', expect.stringMatching(/reach the server/)));
    expect(screen.getByText('What can you do?')).toBeTruthy(); expect(screen.getByText('Find my projects')).toBeTruthy();
    alert.mockRestore();
  });
  test('going back keeps what was chosen', async () => {
    await render(<Onboarding />); await chooseAndContinue(); await fireEvent.press(screen.getByLabelText('Back'));
    expect(screen.getByText('What do you want to build?')).toBeTruthy(); expect(screen.getByText('Continue')).toBeTruthy(); // 'Not sure yet' would show if the choice were lost
  });
});
