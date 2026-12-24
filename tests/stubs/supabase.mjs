// Stand-in for lib/supabase and lib/auth so pure logic that sits next to data hooks can be unit-tested without a network.
const chain = () => new Proxy(() => chain(), { get: (_t, k) => (k === 'then' ? undefined : chain()), apply: () => chain() });
export const supabase = { rpc: async () => ({ data: null, error: null }), from: () => chain(), auth: { getSession: async () => ({ data: { session: null } }) }, storage: { from: () => chain() } };
export const useSession = () => ({ session: null, loading: false });
export const auth = {};
