import type { ProgressPoint, ShownCase, Summary } from "../schemas/similar.ts";
import { explain, type Joint } from "./explain.ts";
import { eligible, K, maskCount, maskPool, shownProgress, type OutcomeCase } from "./masking.ts";
import { round5, similarity, type Features, type ShownFeatures } from "./similarity.ts";

/**
 * The P5 pipeline, pure (platform.md §4.5):
 *
 *   pool (one hospital, one procedure) ─▶ eligible ─▶ mask (k-check, pool-wide) ─▶ similar (shown % ≥ 80)
 *     ─▶ fewer than k? too_few : summary over all similar + the top 8 cases
 *
 * Which cases are similar, their %, their order and their phrases all come from the masked fields, so a
 * reply tells nothing that masking took away. A reply with too few similar cases says nothing at all, not
 * even how many there were.
 */

/** Shown % from which a past case counts as similar [P5.3]. */
export const THRESHOLD = 80;

/** Cases shown at most; the summary counts all similar ones. */
export const SHOW_MAX = 8;

export type MatchOptions = { joint: Joint; k?: number; threshold?: number; showMax?: number };

export type MatchResult =
  { status: "too_few" } | { status: "ok"; summary: Summary; cases: ShownCase[]; someHidden: boolean };

/** The summary's measure: walked with a stick or better by 6 weeks. */
export function walkedBy6w(progress: readonly ProgressPoint[]): boolean {
  const walking = progress.find((p) => p.at === "6w")?.walking;
  return walking === "stick" || walking === "unaided";
}

export function matchCases(her: Features, pool: readonly OutcomeCase[], opts: MatchOptions): MatchResult {
  const k = opts.k ?? K;
  const threshold = opts.threshold ?? THRESHOLD;
  const showMax = opts.showMax ?? SHOW_MAX;
  const cases = pool.filter(eligible);
  const masked = maskPool(cases, k);
  const similar = cases.flatMap((c) => {
    const m = masked.get(c.id);
    if (!m) return [];
    const pct = round5(similarity(her, m.shown));
    return pct >= threshold ? [{ c, shown: m.shown, pct }] : [];
  });
  if (similar.length < k) return { status: "too_few" };
  similar.sort((a, b) => b.pct - a.pct || (a.c.id < b.c.id ? -1 : a.c.id > b.c.id ? 1 : 0));
  const walked = similar.filter((s) => walkedBy6w(s.c.progress)).length;
  return {
    status: "ok",
    summary: { n: similar.length, measure: "walk_stick_6w", count: maskCount(walked, similar.length, k) },
    cases: similar.slice(0, showMax).map(({ c, shown, pct }, i) => {
      const { since, ...features } = shown;
      return {
        n: i + 1,
        similarity: pct,
        features: features satisfies ShownFeatures,
        since,
        progress: shownProgress(c.progress, since),
        ...explain(her, features, opts.joint),
      };
    }),
    someHidden: cases.some((c) => masked.get(c.id) === null),
  };
}
