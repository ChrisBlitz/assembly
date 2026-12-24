// Stand-in for '@/lib/supabase' in the screenshot gallery. In-memory reads, no network, no writes persisted.
import { RPC, TABLES } from './data';

const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
const asHandle = params.get('as') ?? 'priya';
const me = TABLES.profiles.find((p) => p.handle === asHandle) ?? TABLES.profiles[0];
const session = { access_token: 'gallery', refresh_token: 'gallery', expires_in: 3600, token_type: 'bearer', user: { id: me.id, email: `${me.handle}@example.com`, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: new Date().toISOString() } };

const RELATIONS: Record<string, string> = { project_members: 'project_id', project_roles: 'project_id', project_updates: 'project_id', milestones: 'project_id', past_projects: 'user_id' };
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

function build(table: string) {
  let rows: any[] = clone(TABLES[table] ?? []);
  if (table === 'notifications') rows = rows.filter((r) => r.user_id === me.id); // what row-level security does for real
  const embeds: string[] = [];
  let single: 'one' | 'maybe' | null = null;
  let mutation = false;
  const api: any = {
    select(cols?: string) { String(cols ?? '').split(',').map((s) => s.trim()).forEach((c) => { const m = c.match(/^([a-z_]+)\(\*\)$/); if (m) embeds.push(m[1]); }); return api; },
    eq(k: string, v: unknown) { rows = rows.filter((r) => r[k] === v); return api; },
    neq(k: string, v: unknown) { rows = rows.filter((r) => r[k] !== v); return api; },
    in(k: string, v: unknown[]) { rows = rows.filter((r) => v.includes(r[k])); return api; },
    is(k: string, v: unknown) { rows = rows.filter((r) => (r[k] ?? null) === v); return api; },
    order(k: string, o?: { ascending?: boolean }) { const dir = o?.ascending === false ? -1 : 1; rows = [...rows].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * dir); return api; },
    limit(n: number) { rows = rows.slice(0, n); return api; },
    range(a: number, b: number) { rows = rows.slice(a, b + 1); return api; },
    gt(k: string, v: any) { rows = rows.filter((r) => r[k] > v); return api; }, gte(k: string, v: any) { rows = rows.filter((r) => r[k] >= v); return api; },
    lt(k: string, v: any) { rows = rows.filter((r) => r[k] < v); return api; }, lte(k: string, v: any) { rows = rows.filter((r) => r[k] <= v); return api; },
    or() { return api; }, not() { return api; }, filter() { return api; }, match() { return api; }, ilike() { return api; }, contains() { return api; }, overlaps() { return api; }, textSearch() { return api; },
    abortSignal() { return api; }, returns() { return api; }, csv() { return api; },
    maybeSingle() { single = 'maybe'; return api; },
    single() { single = 'one'; return api; },
    insert() { mutation = true; return api; }, update() { mutation = true; return api; }, upsert() { mutation = true; return api; }, delete() { mutation = true; return api; },
    then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
      if (mutation) return Promise.resolve({ data: null, error: null }).then(res, rej);
      for (const e of embeds) { if (!TABLES[e]) continue; const fk = RELATIONS[e]; rows = rows.map((r) => ({ ...r, [e]: clone(TABLES[e] ?? []).filter((x) => x[fk] === r.id) })); }
      // Embedded tables that live inside project rows in the demo data
      if (table === 'projects') rows = rows.map((r) => r);
      const data = single ? rows[0] ?? null : rows;
      return Promise.resolve({ data, error: null }).then(res, rej);
    },
  };
  return api;
}

const channel: any = {
  on: () => channel, subscribe: (cb?: (s: string) => void) => { setTimeout(() => cb?.('SUBSCRIBED'), 0); return channel; }, unsubscribe: async () => 'ok',
  track: async () => 'ok', untrack: async () => 'ok', presenceState: () => ({}), send: async () => 'ok',
};

export const supabase: any = {
  from: build,
  rpc: (name: string, args: unknown) => Promise.resolve({ data: RPC[name] ? RPC[name](args) : null, error: null }),
  channel: () => channel,
  removeChannel: async () => 'ok',
  functions: { invoke: async () => ({ data: null, error: null }) },
  auth: {
    getSession: async () => ({ data: { session }, error: null }),
    getUser: async () => ({ data: { user: session.user }, error: null }),
    getUserIdentities: async () => ({ data: { identities: [] }, error: null }),
    refreshSession: async () => ({ data: { session }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null }),
    startAutoRefresh: () => {}, stopAutoRefresh: () => {},
  },
  storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ data: [], error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: { signedUrl: '' }, error: null }) }) },
};
