import { useEffect, useState } from 'react';

/**
 * Which "continue with" buttons to show. Supabase publishes, to anyone, which sign-in providers a project has switched on
 * (`/auth/v1/settings`, the same public call the app's own health check makes). A button for a provider that is off would only
 * ever fail, so it is hidden until the provider is enabled in the Supabase dashboard. Any error means "hide it".
 *
 * GitHub is not one switch. Three separate things can each be on or off (see `GithubCapability` below), and none implies another.
 */
export type OAuthProviders = { google: boolean; github: boolean };
const NONE: OAuthProviders = { google: false, github: false };
let cached: Promise<OAuthProviders> | null = null;

export function loadOAuthProviders(): Promise<OAuthProviders> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL, key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  if (!url || !key || typeof fetch !== 'function') return Promise.resolve(NONE);
  cached ??= fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
    .then((r) => (r.ok ? r.json() : null))
    .then((j): OAuthProviders => ({ google: !!j?.external?.google, github: !!j?.external?.github }))
    .catch(() => { cached = null; return NONE; });
  return cached;
}

/** Tests only: forget the remembered answer. */
export const resetOAuthProvidersCache = () => { cached = null; };

export function useOAuthProviders(): OAuthProviders {
  const [p, setP] = useState<OAuthProviders>(NONE);
  useEffect(() => { let live = true; loadOAuthProviders().then((v) => { if (live) setP(v); }); return () => { live = false; }; }, []);
  return p;
}


/**
 * The three GitHub capabilities, each decided on its own:
 *  - `connect`: link a GitHub account (needs the GitHub sign-in provider switched on in Supabase Auth).
 *  - `verify`:  "Check on GitHub" and the automatic check after a check-in (needs the `github-verify` Edge Function deployed and reachable).
 *  - `sync`:    "Sync PRs and commits" for a team (needs the `github-activity` Edge Function deployed and reachable).
 * Turning the provider on says nothing about the functions, and deploying a function says nothing about the provider.
 */
export type GithubCapability = 'connect' | 'verify' | 'sync';
const FUNCTION_FOR = { verify: 'github-verify', sync: 'github-activity' } as const;
const probes = new Map<string, Promise<boolean>>();

/**
 * Is this Edge Function deployed, and does it accept this website? An OPTIONS request is the browser's own "may I call you?" question.
 * Every function answers it (with no sign-in and without running anything) from an allowed origin; a function that is not deployed
 * answers 404 and a deployed one that does not list this site answers 403. Only a plain 200 counts. Any failure means "not available".
 */
function functionAvailable(name: string): Promise<boolean> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  if (!url || typeof fetch !== 'function') return Promise.resolve(false);
  let p = probes.get(name);
  if (!p) {
    p = fetch(`${url}/functions/v1/${name}`, { method: 'OPTIONS' })
      .then((r) => r.status === 200)
      .catch(() => { probes.delete(name); return false; });
    probes.set(name, p);
  }
  return p;
}

export function loadGithubCapability(cap: GithubCapability): Promise<boolean> {
  return cap === 'connect' ? loadOAuthProviders().then((p) => p.github) : functionAvailable(FUNCTION_FOR[cap]);
}

/** Tests only: forget every remembered answer. */
export const resetGithubCapabilities = () => { cached = null; probes.clear(); };

/** True only when that GitHub capability can really work right now. False while loading and on any error, so nothing is shown that could fail. */
export function useGithubCapability(cap: GithubCapability): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => { let live = true; loadGithubCapability(cap).then((v) => { if (live) setOn(v); }); return () => { live = false; }; }, [cap]);
  return on;
}
