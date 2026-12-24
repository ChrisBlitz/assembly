const { auth } = jest.requireActual('@/lib/auth') as typeof import('@/lib/auth');
import { supabase } from '@/lib/supabase';

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn(async () => ({ type: 'cancel' })), maybeCompleteAuthSession: jest.fn() }));

// Google and GitHub sign-in: the provider names, the redirect, the error wording, and recording a GitHub sign-in as a proven account.
const sb = () => supabase as any;
beforeEach(() => {
  jest.clearAllMocks();
  sb().auth = { ...sb().auth, signInWithOAuth: jest.fn(async () => ({ data: { url: 'https://provider.example/auth' }, error: null })), exchangeCodeForSession: jest.fn(async () => ({ error: null })), setSession: jest.fn(async () => ({ error: null })), getUserIdentities: jest.fn(async () => ({ data: { identities: [] }, error: null })) };
  sb().rpc = jest.fn(async () => ({ data: null, error: null }));
});

describe('signing in with a provider', () => {
  test.each([['google', 'Google'], ['github', 'GitHub']] as const)('%s: asks Supabase for that provider only, with no extra scopes or secrets', async (provider, label) => {
    await (provider === 'google' ? auth.signInWithGoogle() : auth.signInWithGithub());
    const call = sb().auth.signInWithOAuth.mock.calls[0][0];
    expect(call.provider).toBe(provider);
    expect(Object.keys(call.options).sort()).toEqual(['redirectTo', 'skipBrowserRedirect']);   // phone path; the website path sends only redirectTo
    expect(JSON.stringify(call)).not.toMatch(/secret|client_secret|password/i);
    expect(label).toBeTruthy();
  });
  test.each([['google', 'Google sign-in isn’t switched on yet.'], ['github', 'GitHub sign-in isn’t switched on yet.']] as const)('%s: a provider that is not enabled gives a plain message', async (provider, message) => {
    sb().auth.signInWithOAuth = jest.fn(async () => ({ data: null, error: { message: 'Unsupported provider: provider is not enabled' } }));
    const res = provider === 'google' ? await auth.signInWithGoogle() : await auth.signInWithGithub();
    expect(res).toEqual({ ok: false, message });
  });
});

describe('coming back from a provider', () => {
  test('a returned error is shown and no session is stored', async () => {
    const res = await auth.finishOAuthReturn('https://www.assemblyapp.dev/sign-in?error=access_denied&error_description=Access+denied');
    expect(res.ok).toBe(false); expect(sb().auth.exchangeCodeForSession).not.toHaveBeenCalled(); expect(sb().rpc).not.toHaveBeenCalled();
  });
  test('a code is exchanged for the session (PKCE)', async () => {
    const res = await auth.finishOAuthReturn('https://www.assemblyapp.dev/sign-in?code=abc123');
    expect(res).toEqual({ ok: true }); expect(sb().auth.exchangeCodeForSession).toHaveBeenCalledWith('abc123');
  });
  test('a failed exchange is an error and nothing else runs', async () => {
    sb().auth.exchangeCodeForSession = jest.fn(async () => ({ error: { message: 'invalid flow state' } }));
    const res = await auth.finishOAuthReturn('https://www.assemblyapp.dev/sign-in?code=bad');
    expect(res.ok).toBe(false); expect(sb().rpc).not.toHaveBeenCalled();
  });
  test('after a GitHub sign-in the GitHub account is recorded as proven (same server function as Settings)', async () => {
    sb().auth.getUserIdentities = jest.fn(async () => ({ data: { identities: [{ provider: 'github' }] }, error: null }));
    await auth.finishOAuthReturn('https://www.assemblyapp.dev/sign-in?code=abc');
    expect(sb().rpc).toHaveBeenCalledWith('sync_github_identity');
  });
  test('after a Google sign-in nothing about GitHub is recorded', async () => {
    sb().auth.getUserIdentities = jest.fn(async () => ({ data: { identities: [{ provider: 'google' }] }, error: null }));
    await auth.finishOAuthReturn('https://www.assemblyapp.dev/sign-in?code=abc');
    expect(sb().rpc).not.toHaveBeenCalled();
  });
  test('recording the GitHub account can never break the sign-in', async () => {
    sb().auth.getUserIdentities = jest.fn(async () => ({ data: { identities: [{ provider: 'github' }] }, error: null }));
    sb().rpc = jest.fn(async () => { throw new Error('function missing'); });
    expect(await auth.finishOAuthReturn('https://www.assemblyapp.dev/sign-in?code=abc')).toEqual({ ok: true });
  });
});
