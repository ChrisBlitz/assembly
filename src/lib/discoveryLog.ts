import { AppState } from 'react-native';
import { scoringId } from '@/lib/scoringConfig';
import { supabase } from '@/lib/supabase';

/**
 * Measures recommendations: which projects someone was shown (impressions), which they opened, and — when they apply —
 * where that project came from. Events are batched and written in the background; the database keeps one per project,
 * surface and day, assigns the A/B variant itself, and reports rates per variant (recommendation_report / _lift, 041).
 * Logging never blocks or breaks the app: failures are dropped.
 */
export type Surface = 'discover' | 'search' | 'home' | 'top_picks' | 'similar' | 'other';
type Event = { project_id: string; kind: 'impression' | 'open'; surface: Surface; rank?: number; score?: number; scoring_version?: string; ranked_with?: 'weighted' | 'embedding'; tries?: number };

let queue: Event[] = [];
const sentToday = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let disabled = false; // e.g. migration 041 not run yet
let noScoringColumns = false; // migration 049 not run yet: send events without the scoring version until it is

/** Where each project was last opened from, so an application can say where it came from. */
const lastSource = new Map<string, { surface: Surface; rank?: number }>();
/** How each project was ranked when it was last shown, so its open carries the same scoring. */
const rankedAs = new Map<string, { scoring_version: string; ranked_with: 'weighted' | 'embedding' }>();

const key = (e: Event) => `${new Date().toISOString().slice(0, 10)}|${e.kind}|${e.surface}|${e.project_id}`;

/** A failed write is tried again a little later (up to 3 more times), then dropped; the app never waits on it or shows an error. */
const RETRY_MS = 30_000, MAX_TRIES = 3;
function retry(batch: Event[]) {
  const keep = batch.filter((e) => (e.tries ?? 0) < MAX_TRIES).map((e) => ({ ...e, tries: (e.tries ?? 0) + 1 }));
  batch.filter((e) => (e.tries ?? 0) >= MAX_TRIES).forEach((e) => sentToday.delete(key(e))); // given up: a later view may log it again
  if (!keep.length) return;
  queue = [...keep, ...queue];
  if (!timer) timer = setTimeout(flush, RETRY_MS);
}

async function flush() {
  timer = null;
  if (disabled || !queue.length) return;
  const batch = queue; queue = [];
  try {
    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) return;
    const send = (withScoring: boolean) => supabase.from('discovery_events').upsert(
      batch.map(({ tries: _t, scoring_version, ranked_with, ...e }) => ({ ...e, ...(withScoring ? { scoring_version, ranked_with } : null), user_id: uid, variant: 'control' })),   // the server overwrites variant with the person's real one
      { onConflict: 'user_id,project_id,kind,surface,day', ignoreDuplicates: true },
    );
    let { error } = await send(!noScoringColumns);
    // Before migration 049 the two scoring columns do not exist: send the same events without them rather than losing them.
    if (error && !noScoringColumns && /scoring_version|ranked_with/i.test(error.message)) { noScoringColumns = true; ({ error } = await send(false)); }
    if (!error) return;
    if (/discovery_events|does not exist|schema cache/i.test(error.message)) disabled = true;
    else retry(batch);
  } catch {
    retry(batch);
  }
}

function push(e: Event) {
  const k = key(e);
  if (sentToday.has(k)) return;
  sentToday.add(k);
  queue.push(e);
  if (!timer) timer = setTimeout(flush, 4000);
}

AppState.addEventListener('change', (s) => { if (s !== 'active') void flush(); });

/**
 * A project card became visible in a ranked list. `usedEmbeddings` says whether this ranking used pgvector similarity (the
 * embedding group, once their embeddings exist) or the original weighted score. Search results are ordered by text relevance,
 * not by the recommendation score, so they carry no scoring version.
 */
export function logImpression(projectId: string, surface: Surface, rank?: number, score?: number, usedEmbeddings?: boolean) {
  const scored = surface !== 'search' && usedEmbeddings !== undefined;
  const how = scored ? { scoring_version: scoringId(), ranked_with: usedEmbeddings ? 'embedding' as const : 'weighted' as const } : undefined;
  if (how) rankedAs.set(projectId, how);
  push({ project_id: projectId, kind: 'impression', surface, rank: rank && rank <= 1000 ? rank : undefined, score: score != null && score >= 0 ? Math.round(score) : undefined, ...how });
}

/** A project was opened from a list. */
export function logOpen(projectId: string, surface: Surface, rank?: number) {
  lastSource.set(projectId, { surface, rank });
  push({ project_id: projectId, kind: 'open', surface, rank: rank && rank <= 1000 ? rank : undefined, ...(surface === 'search' ? null : rankedAs.get(projectId)) });
}

/** Where the person found this project (for the application), or 'direct'. */
export function sourceFor(projectId: string): { source: Surface | 'direct'; rank?: number } {
  const s = lastSource.get(projectId);
  return s ? { source: s.surface, rank: s.rank } : { source: 'direct' };
}

/** For tests. */
export const __resetDiscoveryLog = () => { queue = []; sentToday.clear(); lastSource.clear(); rankedAs.clear(); disabled = false; noScoringColumns = false; if (timer) clearTimeout(timer); timer = null; };
