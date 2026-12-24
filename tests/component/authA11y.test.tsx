import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import SignIn from '@/app/(auth)/sign-in';
import Legal from '@/app/legal/[doc]';
import { resetOAuthProvidersCache } from '@/lib/authProviders';

// Regression tests for the accessibility defects found in the PRD v4 audit (B1 to B3).
// The real keyboard behaviour (Tab order, Enter, PageDown, axe-core) is checked in a browser; these keep the markup that makes it work.
const providersOn = () => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'; process.env.EXPO_PUBLIC_SUPABASE_KEY = 'sb_publishable_test'; resetOAuthProvidersCache();
  (globalThis as any).fetch = jest.fn(async () => ({ ok: true, json: async () => ({ external: { google: true, github: true } }) }));
};
beforeEach(() => { jest.clearAllMocks(); });

describe('B1: the Terms and Privacy Policy words on the sign-up form are real links', () => {
  test.each([['Terms', '/legal/terms'], ['Privacy Policy', '/legal/privacy']])('%s is a link to %s that opens in the app', async (label, path) => {
    await render(<SignIn />);
    const el = screen.getByText(label);
    expect(el.props.accessibilityRole).toBe('link');
    expect(el.props.href).toBe(path);                       // react-native-web renders this as <a href>: focusable, Enter works, announced as a link
    const preventDefault = jest.fn();
    await fireEvent.press(el, { preventDefault });
    expect(router.push).toHaveBeenCalledWith(path);
    expect(preventDefault).toHaveBeenCalled();             // the app navigates; the browser does not reload the page
  });
});

describe('B3: the Google button name matches what is on screen', () => {
  test('the visible text is just "Google" (the logo is a drawing, not a letter), and the name contains it', async () => {
    providersOn(); await render(<SignIn />);
    const btn = await waitFor(() => screen.getByLabelText('Continue with Google'));
    expect(screen.queryByText('G')).toBeNull();            // no stray text letter in the button
    expect(screen.getByText('Google')).toBeTruthy();
    expect(String(btn.props.accessibilityLabel)).toContain('Google');
    expect(screen.getByLabelText('Continue with GitHub')).toBeTruthy();
  });
});

describe('B2: the legal text can be reached and scrolled with the keyboard', () => {
  test.each(['privacy', 'terms'])('the %s page scroll area is focusable, named, and a region', async (doc) => {
    require('expo-router').useLocalSearchParams = () => ({ doc });
    await render(<Legal />);
    const title = doc === 'terms' ? 'Terms of Service' : 'Privacy Policy';
    const area = screen.getByLabelText(title);
    expect(area.props.tabIndex).toBe(0);
    expect(area.props.role).toBe('region');
  });
});
