// The browser-origin wrapper around every Edge Function handler. No Deno APIs, so it is unit-tested under Node.
import { originAllowed, type OriginConfig } from './origins.ts';

const ALLOW_HEADERS = 'authorization, x-client-info, apikey, content-type';
const ALLOW_METHODS = 'POST, OPTIONS';

const refuse = (status: number, error: string, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', Vary: 'Origin', ...extra } });

/**
 *  - Browser request from an origin that is not allowed (including the opaque origin "null"): 403, handler never runs.
 *  - Allowed origin: that exact origin is echoed back (never "*"), with `Vary: Origin`, on every response including errors.
 *  - OPTIONS preflight from an allowed origin: 204-style "ok" with the allowed methods and headers.
 *  - No Origin header (phone app, scheduled sweep, curl): handler runs; the handler still authenticates the caller.
 *  - A handler that throws becomes a JSON 500 that still carries the CORS headers, so the browser shows the real error, not a CORS failure.
 */
export function withCors(handler: (req: Request) => Promise<Response> | Response, cfg: OriginConfig) {
  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('Origin');
    const cors: Record<string, string> = { Vary: 'Origin' };
    if (origin !== null) {
      if (!originAllowed(origin, cfg)) return refuse(403, 'Origin not allowed');
      cors['Access-Control-Allow-Origin'] = origin;
      if (req.method === 'OPTIONS') {
        cors['Access-Control-Allow-Headers'] = ALLOW_HEADERS;
        cors['Access-Control-Allow-Methods'] = ALLOW_METHODS;
        cors['Access-Control-Max-Age'] = '600';
      }
    }
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    let res: Response;
    try { res = await handler(req); } catch { return refuse(500, 'Something went wrong', cors); }
    // Copy into a fresh Response so a handler that returned an immutable one can't break the headers.
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}
