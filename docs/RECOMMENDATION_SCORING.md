# Recommendation scoring: configuration, versions and calibration

Everything that decides how projects are scored lives in `src/lib/scoringConfig.ts`: the six signal weights, the two similarity thresholds, and the version label. Change numbers there, nowhere else.

## Versions
- Every impression and open records `scoring_version` (for example `w1:3fa9c2d1`) and `ranked_with` (`weighted` = original score, `embedding` = with pgvector similarity). Needs migration 049.
- The part after the colon is a fingerprint of the weights and thresholds, computed automatically. The label (`w1`) is bumped **by hand** when the scoring *logic* changes (a new signal, a different formula in `src/lib/recommend.ts`), because a fingerprint of numbers cannot see that.
- `tests/unit/scoring_config.test.ts` fails if a weight or threshold changes without a matching row for the label, so a recorded version always means exactly one configuration.
- The app computes the ranking, so the version is what the app says it ran. The database enforces what it can check: someone in the control group is never recorded as ranked with embeddings, and an application takes its version from that person's own latest impression of the project, not from what the client claims.
- Search results are ordered by text relevance, not by this score, so search impressions carry no version.

## Why the semantic thresholds are 0.80 and 0.88
`gte-small` cosine similarities are crowded into a narrow band. On the controlled corpus in `tests/fixtures/gte_small.json` (5 invented profiles x 5 invented projects, 25 real-vector pairs):

| Pair type | n | min | median | max |
|---|---|---|---|---|
| matched (a profile and the project built for them) | 5 | 0.847 | 0.880 | 0.896 |
| adjacent (plausibly related, for example "students") | 4 | 0.826 | 0.837 | 0.860 |
| unrelated | 16 | 0.783 | 0.796 | 0.815 |

- **0.80 (signal 0)** is about the median of the unrelated pairs, so most unrelated pairs earn nothing.
- **0.88 (signal 1)** is about the median of the matched pairs, so a clearly matching pair earns the full semantic weight.
- The earlier values (0.72 and 0.88) assumed unrelated texts sit near 0.72. The real model puts them near 0.80, which let unrelated projects earn 40-70% of the semantic weight and be labelled "Close in meaning".

**These are not universally calibrated.** 25 pairs, written by us, short English texts, one model, no real beta data. Treat them as a starting point and re-measure.

## How to re-measure with real data
1. Once the beta has real profiles and projects with embeddings, pick 30-50 people and list, for each, the projects you would call clearly relevant and clearly irrelevant (by hand, before looking at scores).
2. Compute the similarity for those pairs and compare the two groups the way the table above does (medians and the gap between them).
3. Move `AFFINITY_FLOOR` toward the irrelevant median and `AFFINITY_CEIL` toward the relevant median, bump `SCORING_VERSION` (for example `w2`), and add the matching row in `tests/unit/scoring_config.test.ts`.
4. Because the version is recorded, `recommendation_report_by_scoring(30)` and `supabase/evaluate_recommendations.sql` then show results for old and new scoring separately.

## Which accounts count in experiment reports (migration 049)
Reports and `evaluate_recommendations.sql` count real members only. An account is excluded if it is an administrator, if it is flagged with `select set_account_kind('<user id>', 'test');` (stored in auth app metadata, which signed-in people cannot edit), or if its email matches a row in `internal_email_rules`. No list of user ids to maintain.
