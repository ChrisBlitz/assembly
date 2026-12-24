import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import SignIn from '@/app/(auth)/sign-in';
import { resetOAuthProvidersCache } from '@/lib/authProviders';

const projectSays = (google: boolean, github = false) => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'; process.env.EXPO_PUBLIC_SUPABASE_KEY = 'sb_publishable_test';
  resetOAuthProvidersCache();
  (globalThis as any).fetch = jest.fn(async () => ({ ok: true, json: async () => ({ external: { google, github } }) }));
};

// Stage 4: the public sign-in page must not offer a button that cannot work.
describe('sign-in page, launch readiness', () => {
  afterEach(() => jest.restoreAllMocks());

  test('no GitHub "coming soon" stub, and no Google button while the provider is off', async () => {
    projectSays(false);
    await render(<SignIn />);
    expect(screen.queryByText('GitHub')).toBeNull();
    expect(screen.queryByText('Google')).toBeNull();
    expect(screen.queryByText('or continue with')).toBeNull();
    expect(screen.getByText('Create Account')).toBeTruthy();
  });

  test('Google appears once the project has it enabled', async () => {
    projectSays(true);
    await render(<SignIn />);
    await waitFor(() => expect(screen.getByLabelText('Continue with Google')).toBeTruthy());
    expect(screen.queryByText('GitHub')).toBeNull();
  });
  test.each([[false, false], [true, false], [false, true], [true, true]])('buttons follow the provider settings: google=%s github=%s', async (google, github) => {
    projectSays(google, github);
    await render(<SignIn />);
    await waitFor(() => expect(!!screen.queryByLabelText('Continue with Google')).toBe(google));
    expect(!!screen.queryByLabelText('Continue with GitHub')).toBe(github);
    expect(!!screen.queryByText('or continue with')).toBe(google || github);
  });
  test('email and password stay available with every provider on', async () => {
    projectSays(true, true);
    await render(<SignIn />);
    await waitFor(() => expect(screen.getByLabelText('Continue with GitHub')).toBeTruthy());
    expect(screen.getByText('Create Account')).toBeTruthy(); expect(screen.getByLabelText('Continue with Google')).toBeTruthy();
  });
  test('each button starts its own provider and shows that provider\'s error', async () => {
    projectSays(true, true);
    const a = require('@/lib/auth').auth;
    a.signInWithGoogle = jest.fn(async () => ({ ok: true })); a.signInWithGithub = jest.fn(async () => ({ ok: false, message: 'GitHub sign-in isn’t switched on yet.' }));
    await render(<SignIn />);
    await waitFor(() => expect(screen.getByLabelText('Continue with GitHub')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Continue with Google'));
    expect(a.signInWithGoogle).toHaveBeenCalledTimes(1); expect(a.signInWithGithub).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Continue with GitHub'));
    await waitFor(() => expect(screen.getByText('GitHub sign-in isn’t switched on yet.')).toBeTruthy());
    expect(a.signInWithGithub).toHaveBeenCalledTimes(1);
  });
});
