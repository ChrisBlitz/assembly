// Which browser origins may call the Edge Functions. Pure (no Deno APIs), so the rules are unit-tested under Node.
//
//   ALLOWED_ORIGINS          comma-separated exact https origins, e.g. "https://app.example.com,https://www.example.com".
//                            Anything that is not a plain https origin (a path, a wildcard, http, a typo) is ignored, never "best effort".
//   ALLOWED_ORIGIN_PATTERNS  comma-separated patterns for Vercel preview hosts: https://<text>*<text>.vercel.app, with exactly one "*"
//                            standing for a single hostname label. For a staging/preview Supabase project only: see the warning in
//                            docs/PRODUCTION_READINESS.md. Leave unset on production.
//   ALLOW_LOCALHOST          "true" allows http://localhost[:port] and http://127.0.0.1[:port] (local development). Off unless it is
//                            exactly "true" (case-insensitive); any other value, including a typo, leaves it OFF.
//
// With nothing set, no browser origin is allowed (fails closed). Callers that send no Origin header (the phone app, the database's
// scheduled sweep) are not browsers and are not subject to these rules; the functions still authenticate them.

export type OriginConfig = { exact: string[]; patterns: string[]; localhost: boolean };

const split = (v: string | undefined | null) => (v ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean);

/** A plain https origin: scheme and host (optionally a port), nothing else. */
const EXACT = /^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/;
/** https://<prefix>*<suffix>.vercel.app: one "*", no port, no path, host ends in .vercel.app. */
const PATTERN = /^https:\/\/[a-z0-9-]*\*[a-z0-9-]*(\.[a-z0-9-]+)*\.vercel\.app$/;

export function originConfig(env: { ALLOWED_ORIGINS?: string; ALLOWED_ORIGIN_PATTERNS?: string; ALLOW_LOCALHOST?: string }): OriginConfig {
  return {
    exact: split(env.ALLOWED_ORIGINS).filter((o) => EXACT.test(o)),
    patterns: split(env.ALLOWED_ORIGIN_PATTERNS).filter((p) => PATTERN.test(p) && (p.match(/\*/g) ?? []).length === 1),
    localhost: (env.ALLOW_LOCALHOST ?? '').trim().toLowerCase() === 'true',
  };
}

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

function matchesPattern(origin: string, pattern: string): boolean {
  const [pre, post] = pattern.split('*');
  const escape = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escape(pre)}[a-z0-9-]+${escape(post)}$`).test(origin);
}

export function originAllowed(origin: string | null | undefined, cfg: OriginConfig): boolean {
  if (!origin) return false;
  const o = origin.trim().replace(/\/+$/, '').toLowerCase();
  if (cfg.exact.includes(o)) return true;
  if (cfg.localhost && LOCAL.test(o)) return true;
  return cfg.patterns.some((p) => matchesPattern(o, p));
}
