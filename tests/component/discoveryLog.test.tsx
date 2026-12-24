// The app's side of recommendation measurement (src/lib/discoveryLog.ts): MOCKED Supabase client. It checks what the app
// sends and how it behaves when sending fails; the database side (dedupe, variant, RLS) is covered in supabase/tests.
import { supabase } from '@/lib/supabase';
import { __resetDiscoveryLog, logImpression, logOpen, sourceFor } from '@/lib/discoveryLog';

const upsert = jest.fn();
let session: any = { data: { session: { user: { id: 'u1' } } } };
beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks(); __resetDiscoveryLog(); session = { data: { session: { user: { id: 'u1' } } } };
  upsert.mockResolvedValue({ error: null });
  (supabase.from as jest.Mock).mockReturnValue({ upsert });
  (supabase.auth as any).getSession = async () => session;
});
afterEach(() => { jest.useRealTimers(); });
const flush = async () => { await jest.advanceTimersByTimeAsync(4100); };

test('impressions are batched into one write, with the person\'s id, and the database is told to ignore duplicates', async () => {
  logImpression('p1', 'discover', 1, 82); logImpression('p2', 'discover', 2, 64);
  await flush();
  expect(upsert).toHaveBeenCalledTimes(1);
  const [rows, opts] = upsert.mock.calls[0];
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ project_id: 'p1', kind: 'impression', surface: 'discover', rank: 1, score: 82, user_id: 'u1' });
  expect(opts).toEqual({ onConflict: 'user_id,project_id,kind,surface,day', ignoreDuplicates: true });
});

test('the same project, placement and kind seen again the same day is not queued twice', async () => {
  logImpression('p1', 'discover', 1, 82); logImpression('p1', 'discover', 3, 82); logImpression('p1', 'home', 1, 82); logOpen('p1', 'discover', 1); logOpen('p1', 'discover', 1);
  await flush();
  expect(upsert.mock.calls[0][0].map((r: any) => `${r.kind}:${r.surface}`).sort()).toEqual(['impression:discover', 'impression:home', 'open:discover']);
});

test('rank and score are cleaned: out-of-range rank is dropped, a score is rounded, no score for an unscored project', async () => {
  logImpression('a', 'discover', 5000, 70.6); logImpression('b', 'discover', 2, -1); logImpression('c', 'discover', 3);
  await flush();
  const rows = upsert.mock.calls[0][0];
  expect(rows[0]).toMatchObject({ rank: undefined, score: 71 }); expect(rows[1].score).toBeUndefined(); expect(rows[2].score).toBeUndefined();
});

test('an application is attributed to the place the project was last opened from, else "direct"', () => {
  logOpen('p9', 'home', 2);
  expect(sourceFor('p9')).toEqual({ source: 'home', rank: 2 });
  expect(sourceFor('never-opened')).toEqual({ source: 'direct' });
});

test('signed out: nothing is written and nothing throws', async () => {
  session = { data: { session: null } };
  logImpression('p1', 'discover', 1, 50);
  await flush();
  expect(upsert).not.toHaveBeenCalled();
});

test('a missing table (migration not run) turns logging off quietly', async () => {
  upsert.mockResolvedValue({ error: { message: 'relation "discovery_events" does not exist' } });
  logImpression('p1', 'discover', 1, 50); await flush();
  logImpression('p2', 'discover', 2, 50); await flush();
  expect(upsert).toHaveBeenCalledTimes(1);
});

test('REGRESSION: a brief network failure does not lose the impressions; they are sent on the next attempt', async () => {
  upsert.mockResolvedValueOnce({ error: { message: 'TypeError: Failed to fetch' } }).mockResolvedValue({ error: null });
  logImpression('p1', 'discover', 1, 50);
  await flush();                       // fails
  await jest.advanceTimersByTimeAsync(31_000); // retried
  expect(upsert).toHaveBeenCalledTimes(2);
  expect(upsert.mock.calls[1][0][0]).toMatchObject({ project_id: 'p1' });
});

test('REGRESSION: a write that throws (not just returns an error) never breaks the app, and is retried', async () => {
  upsert.mockRejectedValueOnce(new Error('socket hang up')).mockResolvedValue({ error: null });
  logImpression('p1', 'discover', 1, 50);
  await expect(flush()).resolves.toBeUndefined();
  await jest.advanceTimersByTimeAsync(31_000);
  expect(upsert).toHaveBeenCalledTimes(2);
});

test('retries are limited: a permanently failing write is dropped after a few tries instead of looping forever', async () => {
  upsert.mockResolvedValue({ error: { message: 'Failed to fetch' } });
  logImpression('p1', 'discover', 1, 50);
  await flush(); await jest.advanceTimersByTimeAsync(200_000);
  expect(upsert.mock.calls.length).toBeLessThanOrEqual(4);
});

describe('scoring version (migration 049)', () => {
  const { scoringId } = require('@/lib/scoringConfig');
  test('an impression records the scoring id and whether embeddings ranked it', async () => {
    logImpression('p1', 'discover', 1, 80, true); logImpression('p2', 'discover', 2, 60, false);
    await flush();
    const rows = upsert.mock.calls[0][0];
    expect(rows[0]).toMatchObject({ scoring_version: scoringId(), ranked_with: 'embedding' });
    expect(rows[1]).toMatchObject({ scoring_version: scoringId(), ranked_with: 'weighted' });
    expect(rows[0].scoring_version).toMatch(/^[A-Za-z0-9._:-]{1,40}$/);
  });
  test('an open carries the scoring the project was shown with', async () => {
    logImpression('p1', 'discover', 1, 80, true); logOpen('p1', 'discover', 1);
    await flush();
    const open = upsert.mock.calls[0][0].find((r: any) => r.kind === 'open');
    expect(open).toMatchObject({ scoring_version: scoringId(), ranked_with: 'embedding' });
  });
  test('search results are ordered by text relevance, so they carry no scoring version', async () => {
    logImpression('p1', 'search', 1, undefined, true); logOpen('p1', 'search', 1);
    await flush();
    for (const r of upsert.mock.calls[0][0]) { expect(r.scoring_version).toBeUndefined(); expect(r.ranked_with).toBeUndefined(); }
  });
  test('when the caller does not say (older callers), nothing is guessed', async () => {
    logImpression('p1', 'discover', 1, 80); await flush();
    expect(upsert.mock.calls[0][0][0].scoring_version).toBeUndefined();
  });
  test('the retry keeps the version', async () => {
    upsert.mockResolvedValueOnce({ error: { message: 'Failed to fetch' } }).mockResolvedValue({ error: null });
    logImpression('p1', 'discover', 1, 80, false); await flush(); await jest.advanceTimersByTimeAsync(31_000);
    expect(upsert.mock.calls[1][0][0]).toMatchObject({ scoring_version: scoringId(), ranked_with: 'weighted' });
  });
});

describe('before migration 049 is applied', () => {
  test('REGRESSION: if the scoring columns do not exist yet, the same events are sent without them, not lost and not switched off', async () => {
    upsert.mockResolvedValueOnce({ error: { message: 'Could not find the \'ranked_with\' column of \'discovery_events\' in the schema cache' } }).mockResolvedValue({ error: null });
    logImpression('p1', 'discover', 1, 80, true); await flush();
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[1][0][0]).toMatchObject({ project_id: 'p1', kind: 'impression', score: 80 });
    expect(upsert.mock.calls[1][0][0].scoring_version).toBeUndefined();
    expect(upsert.mock.calls[1][0][0].ranked_with).toBeUndefined();
    logImpression('p2', 'discover', 2, 70, false); await flush();   // and logging carries on, without the columns
    expect(upsert).toHaveBeenCalledTimes(3);
    expect(upsert.mock.calls[2][0][0].scoring_version).toBeUndefined();
  });
});
