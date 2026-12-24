import fs from 'node:fs';
import path from 'node:path';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import ResetPassword from '@/app/reset-password';
import { recovery } from '@/lib/recovery';
import { supabase } from '@/lib/supabase';

jest.mock('expo-linking', () => ({ getInitialURL: jest.fn(async () => null), addEventListener: jest.fn(() => ({ remove: jest.fn() })), createURL: jest.fn((p: string) => `assembly://${p}`) }));

jest.mock('@/lib/auth', () => jest.requireActual('@/lib/auth'));

// The password-reset screen. Regression: the reset link signs the person in, and the layout used to treat that as an ordinary
// sign-in (swapping its screens for a splash), which threw them to Home before they could type a new password.
const sb = () => supabase as any;
const LINK = 'https://www.assemblyapp.dev/reset-password#access_token=AAA&refresh_token=BBB&type=recovery';
const open = (url: string | null) => (Linking.getInitialURL as jest.Mock).mockResolvedValue(url);

beforeEach(() => {
  jest.clearAllMocks(); recovery.end();
  sb().auth = { ...sb().auth, setSession: jest.fn(async () => ({ error: null })), signOut: jest.fn(async () => ({ error: null })), getSession: jest.fn(async () => ({ data: { session: { user: { id: 'u' } } } })), updateUser: jest.fn(async () => ({ error: null })) };
});

describe('arriving from the emailed link', () => {
  test('the person is marked as mid-reset BEFORE the link signs them in, and the form appears', async () => {
    let flagAtSignIn: boolean | undefined;
    sb().auth.setSession = jest.fn(async () => { flagAtSignIn = recovery.active(); return { error: null }; });
    open(LINK); await render(<ResetPassword />);
    await waitFor(() => expect(screen.getByText('Update password')).toBeTruthy());
    expect(flagAtSignIn).toBe(true); expect(recovery.active()).toBe(true);     // still mid-reset: nothing ended it
    expect(sb().auth.setSession).toHaveBeenCalledWith({ access_token: 'AAA', refresh_token: 'BBB' });
  });
  test('an expired or reused link says so, ends the reset and signs nobody in', async () => {
    open('https://www.assemblyapp.dev/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    await render(<ResetPassword />);
    await waitFor(() => expect(screen.getByText(/reset link has expired/)).toBeTruthy());
    expect(screen.getByText('Link problem')).toBeTruthy(); expect(screen.queryByText('Update password')).toBeNull();
    expect(recovery.active()).toBe(false); expect(sb().auth.setSession).not.toHaveBeenCalled();
  });
  test('tokens that Supabase refuses: plain message, reset ended, the half session is removed', async () => {
    sb().auth.setSession = jest.fn(async () => ({ error: { message: 'invalid JWT' } }));
    open(LINK); await render(<ResetPassword />);
    await waitFor(() => expect(screen.getByText(/reset link has expired/)).toBeTruthy());
    expect(recovery.active()).toBe(false); expect(sb().auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  test('reloading the page mid-reset (link already gone from the address) keeps the form', async () => {
    recovery.begin(); open(null); await render(<ResetPassword />);
    await waitFor(() => expect(screen.getByText('Update password')).toBeTruthy());
    expect(sb().auth.setSession).not.toHaveBeenCalled(); expect(recovery.active()).toBe(true);
  });
  test('reloading mid-reset after the session is gone says the link expired', async () => {
    recovery.begin(); sb().auth.getSession = jest.fn(async () => ({ data: { session: null } })); open(null); await render(<ResetPassword />);
    await waitFor(() => expect(screen.getByText(/reset link has expired/)).toBeTruthy()); expect(recovery.active()).toBe(false);
  });
  test('opened by hand with no link and no reset in progress: told to use the email link, not signed in', async () => {
    jest.useFakeTimers(); open(null); await render(<ResetPassword />);
    await act(async () => { jest.advanceTimersByTime(4100); });
    expect(screen.getByText(/Open this screen from the link/)).toBeTruthy(); expect(recovery.active()).toBe(false); jest.useRealTimers();
  });
});

describe('choosing the new password', () => {
  test('the form stays until the password is saved; a too-short or refused password keeps the person on the form', async () => {
    open(LINK); await render(<ResetPassword />); await waitFor(() => screen.getByText('Update password'));
    await fireEvent.changeText(screen.getByLabelText('New password'), '123'); await fireEvent.press(screen.getByText('Update password'));
    expect(screen.getByText('Use at least 6 characters.')).toBeTruthy(); expect(sb().auth.updateUser).not.toHaveBeenCalled(); expect(recovery.active()).toBe(true);
    sb().auth.updateUser = jest.fn(async () => ({ error: { message: 'Auth session missing' } }));
    await fireEvent.changeText(screen.getByLabelText('New password'), 'same-password-1'); await fireEvent.press(screen.getByText('Update password'));
    await waitFor(() => expect(screen.getByText(/Auth session missing/)).toBeTruthy()); expect(recovery.active()).toBe(true); expect(screen.getByText('Update password')).toBeTruthy();
  });
  test('saving ends the reset (an ordinary signed-in session from here)', async () => {
    open(LINK); await render(<ResetPassword />); await waitFor(() => screen.getByText('Update password'));
    await fireEvent.changeText(screen.getByLabelText('New password'), 'brand-new-pass-1'); await fireEvent.press(screen.getByText('Update password'));
    await waitFor(() => expect(recovery.active()).toBe(false)); expect(sb().auth.updateUser).toHaveBeenCalledWith({ password: 'brand-new-pass-1' });
  });
});

describe('the rest of the app', () => {
  test('the root layout treats a mid-reset person as signed out (so the reset screen is never swapped for the splash)', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../src/app/_layout.tsx'), 'utf8');
    expect(src).toMatch(/useRecovering\(\)/); expect(src).toMatch(/const session = recovering \? null : signedIn/);
  });
  test('an ordinary password sign-in or sign-out ends a half-finished reset', async () => {
    const { auth } = jest.requireActual('@/lib/auth') as typeof import('@/lib/auth');
    sb().auth.signInWithPassword = jest.fn(async () => ({ error: null }));
    recovery.begin(); await auth.signIn('a@b.co', 'password1'); expect(recovery.active()).toBe(false);
    recovery.begin(); sb().auth.signInWithPassword = jest.fn(async () => ({ error: { message: 'Invalid login credentials' } })); await auth.signIn('a@b.co', 'bad'); expect(recovery.active()).toBe(true);
  });
});
