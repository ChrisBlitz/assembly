// Shared plumbing for Assembly's Edge Functions (Deno).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

import { withCors } from './cors.ts';
import { originConfig } from './origins.ts';

const ORIGINS = originConfig({
  ALLOWED_ORIGINS: Deno.env.get('ALLOWED_ORIGINS') ?? undefined,
  ALLOWED_ORIGIN_PATTERNS: Deno.env.get('ALLOWED_ORIGIN_PATTERNS') ?? undefined,
  ALLOW_LOCALHOST: Deno.env.get('ALLOW_LOCALHOST') ?? undefined,
});

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A server-side failure: the real reason goes to the function logs, the caller gets a plain message (never database or internal wording). */
export function fail(where: string, err: unknown, status = 500) {
  console.error(`[${where}]`, err instanceof Error ? err.message : (err as { message?: string })?.message ?? err);
  return json({ error: 'Something went wrong on our side. Try again in a moment.' }, status);
}
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Starts a function with the browser-origin rules from `_shared/cors.ts` and `_shared/origins.ts` applied. */
export function serve(handler: (req: Request) => Promise<Response> | Response) {
  Deno.serve(withCors(handler, ORIGINS));
}

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;

/** Full access: only after the caller has been checked. */
export const admin = (): SupabaseClient => createClient(URL_, SERVICE, { auth: { persistSession: false } });

/** The signed-in caller (from their JWT), or null. */
export async function caller(req: Request): Promise<{ id: string } | null> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const client = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await client.auth.getUser();
  return data.user ? { id: data.user.id } : null;
}

/** A database client that acts AS the caller: every read goes through Row Level Security, exactly as in the app. */
export function asCaller(req: Request): SupabaseClient {
  return createClient(URL_, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } });
}

/** True when the request carries the service-role key. */
export const isService = (req: Request) => (req.headers.get('Authorization') ?? '') === `Bearer ${SERVICE}`;

/** Compares two strings in time that does not depend on where they differ. */
function sameSecret(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/**
 * True for the scheduled embedding sweep. It proves itself with a shared secret in the `x-sweep-secret` header
 * (EMBED_SWEEP_SECRET, at least 24 characters), so it does not depend on which kind of Supabase API key the project uses.
 * The service-role key in the Authorization header is still accepted.
 */
export function isSweep(req: Request): boolean {
  const secret = Deno.env.get('EMBED_SWEEP_SECRET') ?? '';
  const sent = req.headers.get('x-sweep-secret') ?? '';
  if (secret.length >= 24 && sent.length > 0 && sameSecret(sent, secret)) return true;
  return isService(req);
}

/** GitHub REST call; uses GITHUB_TOKEN when set (5,000 requests/hour instead of 60). */
export async function github(path: string): Promise<{ status: number; body: unknown }> {
  const token = Deno.env.get('GITHUB_TOKEN');
  // GITHUB_API_BASE exists only so the integration tests can point at a local stand-in. Leave it unset in every real environment.
  const base = Deno.env.get('GITHUB_API_BASE') ?? 'https://api.github.com';
  const res = await fetch(`${base}${path}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'assembly-app', 'X-GitHub-Api-Version': '2022-11-28', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  let body: unknown = null;
  try { body = await res.json(); } catch { /* empty body */ }
  return { status: res.status, body };
}
