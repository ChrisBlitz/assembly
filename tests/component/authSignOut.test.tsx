const { auth } = jest.requireActual('@/lib/auth') as typeof import('@/lib/auth');
import { supabase } from '@/lib/supabase';

// Stage 3: signing out must work even when the network call to the server fails.
describe('sign out', () => {
  afterEach(() => jest.restoreAllMocks());

  it('signs out only on this device when the server-wide sign-out fails (offline)', async () => {
    const signOut = jest.fn(async (opts?: { scope?: string }) => (opts?.scope === 'local' ? { error: null } : { error: { message: 'Failed to fetch' } }));
    (supabase.auth as any).signOut = signOut;
    await auth.signOut();
    expect(signOut).toHaveBeenCalledTimes(2);
    expect(signOut).toHaveBeenLastCalledWith({ scope: 'local' });
  });

  it('does a single normal sign-out when the network is fine', async () => {
    const signOut = jest.fn(async () => ({ error: null }));
    (supabase.auth as any).signOut = signOut;
    await auth.signOut();
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
