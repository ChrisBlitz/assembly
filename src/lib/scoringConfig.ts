/**
 * Every number that decides how projects are scored, in one place, so it can be tuned from real beta data.
 *
 * SCORING_VERSION is a label you bump by hand whenever the scoring LOGIC changes (a new signal, a different formula in
 * lib/recommend.ts). The numbers below are fingerprinted automatically, so changing a weight or a threshold changes the
 * recorded id even if you forget to bump the label. The id is written onto every impression and open (migration 049), so
 * a result can always be traced to the scoring that produced it.
 *
 * Why the semantic thresholds are 0.80 and 0.88 (and why that is only a starting point):
 *  gte-small cosine similarity is crowded into a narrow band. On the controlled corpus in tests/fixtures/gte_small.json
 *  (5 invented profiles x 5 invented projects = 25 real-vector pairs) the pairs fell into:
 *      matched (profile + the project built for them)  n=5   min 0.847  median 0.880  max 0.896
 *      adjacent (plausibly related, e.g. "students")    n=4   min 0.826  median 0.837  max 0.860
 *      unrelated                                        n=16  min 0.783  median 0.796  p90 0.809  max 0.815
 *  0.80 is about the median of the unrelated pairs (so most unrelated pairs earn nothing); 0.88 is about the median of
 *  the matched pairs (so a clearly matching pair earns the full weight). The clean gap between unrelated (max 0.815)
 *  and matched (min 0.847) is the reason a middle value works at all.
 *  Limits: 25 pairs, written by us, short English texts, one model. These are NOT universally calibrated. Re-measure on
 *  real profiles and projects once the beta has some (docs/RECOMMENDATION_SCORING.md says how), and expect to move them.
 *  The earlier values (0.72 and 0.88) assumed unrelated texts sit near 0.72; the real model puts them near 0.80.
 */
export const SCORING_VERSION = 'w1';

/** Max points per profile signal (the match % is points earned / points available). */
export const SCORING_WEIGHTS = {
  roleSkills: 34, // your skills vs. the open role that fits you best (related skills count, at 0.6)
  semantic: 22,   // how closely your headline, bio, skills and past work read like the project (word similarity, or pgvector for the embedding group)
  interests: 18,  // the project's category is one of your interests
  tech: 12,       // your skills vs. the project's tech stack
  availability: 9,
  levelFit: 5,    // your experience vs. the level the project asks for
} as const;

/** Cosine similarity at or below the floor counts as 0 ("unrelated"); at or above the ceiling counts as 1 ("clearly about this"). */
export const AFFINITY_FLOOR = 0.80;
export const AFFINITY_CEIL = 0.88;
export const affinitySignal = (similarity: number) => Math.max(0, Math.min(1, (similarity - AFFINITY_FLOOR) / (AFFINITY_CEIL - AFFINITY_FLOOR)));

/** Short stable hash of the numbers above (FNV-1a), so the id changes whenever any of them does. */
const fingerprint = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
export const scoringId = (): string => `${SCORING_VERSION}:${fingerprint(JSON.stringify({ w: SCORING_WEIGHTS, f: AFFINITY_FLOOR, c: AFFINITY_CEIL }))}`;
