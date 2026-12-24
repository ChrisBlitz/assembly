// A small stand-in for the Supabase HTTP API (auth + PostgREST subset), backed by the REAL migrations running in PGlite.
// Requests run as the caller's database role with Row Level Security applied, exactly like the harness's `as()`.
// It is a MOCK of Supabase's API layer (not PostgREST, not GoTrue): used to exercise real application code and real SQL
// together when a real Supabase stack cannot run here. Token format: "test.<user uuid>"; the service key is "service-test-key".
import http from 'node:http';
import crypto from 'node:crypto';

const lit = (v) => (v === null || v === undefined ? 'null' : Array.isArray(v) ? `'{${v.map((x) => `"${String(x).replace(/(["\\])/g, '\\$1')}"`).join(',')}}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/'/g, "''")}'`);
const ident = (s) => { if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw new Error(`bad identifier ${s}`); return `"${s}"`; };
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' };

function filterSql(params) {
  const where = [];
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
    const m = /^(not\.)?(eq|neq|gt|gte|lt|lte|like|ilike|in|is)\.(.*)$/.exec(v);
    if (!m) continue;
    const [, not, op, val] = m;
    let c;
    if (op === 'in') c = `${ident(k)} in (${val.replace(/^\(|\)$/g, '').split(',').map((x) => lit(x.replace(/^"|"$/g, ''))).join(', ')})`;
    else if (op === 'is') c = `${ident(k)} is ${val === 'null' ? 'null' : val === 'true' ? 'true' : 'false'}`;
    else c = `${ident(k)}::text ${OPS[op]} ${lit(op.includes('like') ? val.replace(/\*/g, '%') : val)}`;
    where.push(not ? `not (${c})` : c);
  }
  return where.length ? ' where ' + where.join(' and ') : '';
}

export function startShim({ db, port, serviceKey = 'service-test-key' }) {
  let queue = Promise.resolve();
  const serial = (fn) => (queue = queue.then(fn, fn));
  const send = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(body === undefined || body === null ? (status === 200 ? 'null' : '') : JSON.stringify(body)); };
  const who = (req) => {
    const auth = req.headers.authorization ?? '';
    const m = /^Bearer test\.([0-9a-f-]{36})$/.exec(auth);
    if (m) return { role: 'authenticated', sub: m[1] };
    if (auth === `Bearer ${serviceKey}`) return { role: 'service' };
    return { role: 'anon', sub: '' };
  };
  /** Runs `fn` as the caller's database role. */
  const asCaller = (id, fn) => serial(async () => {
    if (id.role === 'service') return fn();
    await db.exec(`set role ${id.role}; select set_config('request.jwt.claim.sub', '${id.sub ?? ''}', false)`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`); }
  });
  const pgError = (e) => {
    const code = e.code ?? 'P0001'; const msg = String(e.message ?? e);
    const status = code === '42501' ? (/row-level security/.test(msg) ? 403 : 401) : code === '23505' ? 409 : code === '42883' || code === '42P01' ? 404 : 400;
    return { status, body: { code, message: msg, details: e.detail ?? null, hint: e.hint ?? null } };
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const id = who(req);
    try {
      // ── Auth ──
      if (url.pathname === '/auth/v1/user' && req.method === 'GET') {
        return id.role === 'authenticated' ? send(res, 200, { id: id.sub, aud: 'authenticated', role: 'authenticated', email: `${id.sub}@test.dev` }) : send(res, 401, { code: 401, msg: 'invalid JWT' });
      }
      if (url.pathname === '/auth/v1/signup' && req.method === 'POST') {
        const b = JSON.parse(await readBody(req)); const uid = crypto.randomUUID();
        await serial(() => db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,$2,$3)`, [uid, b.email, JSON.stringify(b.data ?? {})]));
        return send(res, 200, { access_token: `test.${uid}`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid, email: b.email, aud: 'authenticated', role: 'authenticated', user_metadata: b.data ?? {} } });
      }
      if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
        const b = JSON.parse(await readBody(req));
        const u = (await serial(() => db.query(`select id from auth.users where email = $1`, [b.email]))).rows[0];
        if (!u) return send(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        return send(res, 200, { access_token: `test.${u.id}`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: u.id, email: b.email, aud: 'authenticated', role: 'authenticated' } });
      }
      // ── RPC ──
      const rpc = /^\/rest\/v1\/rpc\/([a-z_0-9]+)$/.exec(url.pathname);
      if (rpc && (req.method === 'POST' || req.method === 'GET')) {
        const args = req.method === 'POST' ? JSON.parse((await readBody(req)) || '{}') : Object.fromEntries(url.searchParams);
        const name = rpc[1];
        const out = await asCaller(id, async () => {
          const isVoid = (await db.query(`select prorettype::regtype::text t from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace limit 1`, [name])).rows[0]?.t === 'void';
          const r = await db.query(`select * from public.${ident(name)}(${Object.entries(args).map(([k, v]) => `${ident(k)} => ${lit(v)}`).join(', ')})`);
          if (isVoid) return { void: true };
          const keys = Object.keys(r.rows[0] ?? {});
          return { body: r.rows.length === 1 && keys.length === 1 && keys[0] === name ? r.rows[0][name] : r.rows };
        }).catch((e) => ({ err: pgError(e) }));
        if (out.err) return send(res, out.err.status, out.err.body);
        return out.void ? (res.writeHead(204), res.end()) : send(res, 200, out.body);
      }
      // ── Tables ──
      const tbl = /^\/rest\/v1\/([a-z_0-9]+)$/.exec(url.pathname);
      if (tbl) {
        const t = `public.${ident(tbl[1])}`; const accept = req.headers.accept ?? ''; const prefer = req.headers.prefer ?? '';
        const wantRows = prefer.includes('return=representation'); const single = accept.includes('vnd.pgrst.object');
        const cols = (url.searchParams.get('select') ?? '*').split(',').map((c) => c.trim()).filter(Boolean).map((c) => (c === '*' ? '*' : ident(c))).join(', ') || '*';
        const respond = (rows, status = 200) => (single ? (rows.length === 1 ? send(res, status, rows[0]) : send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `${rows.length} rows` })) : send(res, status, rows));
        const result = await asCaller(id, async () => {
          if (req.method === 'GET' || req.method === 'HEAD') {
            const order = url.searchParams.get('order'); const limit = url.searchParams.get('limit');
            const o = order ? ' order by ' + order.split(',').map((x) => { const [c, d] = x.split('.'); return `${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}`; }).join(', ') : '';
            return { rows: (await db.query(`select ${cols} from ${t}${filterSql(url.searchParams)}${o}${limit ? ` limit ${Number(limit)}` : ''}`)).rows, status: 200 };
          }
          if (req.method === 'POST') {
            const body = JSON.parse(await readBody(req)); const list = Array.isArray(body) ? body : [body];
            const keys = [...new Set(list.flatMap((r) => Object.keys(r)))];
            const values = list.map((r) => `(${keys.map((k) => (k in r ? lit(r[k]) : 'default')).join(', ')})`).join(', ');
            const upsert = prefer.includes('resolution=merge-duplicates') || prefer.includes('resolution=ignore-duplicates');
            const conflict = url.searchParams.get('on_conflict');
            const tail = upsert && conflict ? ` on conflict (${conflict.split(',').map(ident).join(', ')}) ${prefer.includes('ignore') ? 'do nothing' : `do update set ${keys.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(', ')}`}` : '';
            const r = await db.query(`insert into ${t} (${keys.map(ident).join(', ')}) overriding system value values ${values}${tail} returning *`.replace('overriding system value ', ''));
            return { rows: r.rows, status: 201 };
          }
          if (req.method === 'PATCH') {
            const body = JSON.parse(await readBody(req));
            const sets = Object.entries(body).map(([k, v]) => `${ident(k)} = ${lit(v)}`).join(', ');
            return { rows: (await db.query(`update ${t} set ${sets}${filterSql(url.searchParams)} returning *`)).rows, status: 200 };
          }
          if (req.method === 'DELETE') return { rows: (await db.query(`delete from ${t}${filterSql(url.searchParams)} returning *`)).rows, status: 200 };
          return { rows: [], status: 405 };
        }).catch((e) => ({ err: pgError(e) }));
        if (result.err) return send(res, result.err.status, result.err.body);
        if (req.method === 'GET' || req.method === 'HEAD') return respond(result.rows);
        if (wantRows) return respond(result.rows, result.status);
        res.writeHead(204); return res.end();
      }
      send(res, 404, { message: `shim: no route for ${req.method} ${url.pathname}` });
    } catch (e) { const x = pgError(e); send(res, x.status, x.body); }
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}
