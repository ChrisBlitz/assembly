// Computes pgvector embeddings with Supabase's built-in gte-small model (384 dimensions, runs inside the Edge Runtime;
// no API key, no third-party service).
//
//   POST { kind: 'profile' | 'project', id }  — signed in: refresh your own profile, or a project you own, right away
//   POST {}                                    — the scheduled sweep (x-sweep-secret, or the service-role key): embed up to 50 new or changed rows
import { admin, caller, fail, isSweep, isUuid, json, serve } from '../_shared/http.ts';

// deno-lint-ignore no-explicit-any
const model = new (globalThis as any).Supabase.ai.Session('gte-small');
const embed = async (text: string): Promise<number[]> => Array.from(await model.run(text.slice(0, 4000), { mean_pool: true, normalize: true }) as number[]);

serve(async (req) => {
  const db = admin();
  const body = await req.json().catch(() => ({}));

  if (body?.kind && body?.id) {
    if (!isUuid(body.id)) return json({ error: 'Unknown id' }, 400);
    const me = await caller(req);
    if (!me) return json({ error: 'Sign in first' }, 401);
    if (body.kind !== 'profile' && body.kind !== 'project') return json({ error: 'Unknown kind' }, 400);
    // Ask as the caller whether they may refresh this row.
    const allowed = body.kind === 'profile' ? body.id === me.id
      : !!(await db.from('projects').select('id').eq('id', body.id).eq('owner_id', me.id).maybeSingle()).data;
    if (!allowed) return json({ error: 'Not yours to refresh' }, 403);
    const { data } = await db.rpc('embedding_source', { p_kind: body.kind, p_id: body.id });
    const row = (data ?? [])[0];
    if (!row) return json({ embedded: 0 });
    // Nothing changed since the last embedding: skip the model (so repeated saves or calls cost nothing).
    const [table, idCol] = body.kind === 'profile' ? ['profile_embeddings', 'user_id'] : ['project_embeddings', 'project_id'];
    const { data: existing } = await db.from(table).select('source_hash').eq(idCol, body.id).maybeSingle();
    if (existing?.source_hash === row.source_hash) return json({ embedded: 0, unchanged: true });
    const vector = await embed(row.body);
    const { error } = await db.rpc('store_embedding', { p_kind: body.kind, p_id: body.id, p_embedding: JSON.stringify(vector), p_hash: row.source_hash });
    return error ? fail('embed', error) : json({ embedded: 1 });
  }

  if (!isSweep(req)) return json({ error: 'The sweep is server-only' }, 403);
  const { data: backlog, error } = await db.rpc('embedding_backlog', { p_limit: 50 });
  if (error) return fail('embed-sweep', error);
  let done = 0;
  for (const row of backlog ?? []) {
    const vector = await embed(row.body);
    const r = await db.rpc('store_embedding', { p_kind: row.kind, p_id: row.id, p_embedding: JSON.stringify(vector), p_hash: row.source_hash });
    if (!r.error) done++;
  }
  return json({ embedded: done, remaining: (backlog?.length ?? 0) >= 50 });
});
