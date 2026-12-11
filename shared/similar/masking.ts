import type { Side } from "../record/procedures.ts";
import type { MaskedCount, ProgressPoint, Since } from "../schemas/similar.ts";
import {
  klBand,
  widenAge,
  type AgeBand,
  type BmiBand,
  type Hba1cBand,
  type KlGrade,
  type Sex,
  type ShownFeatures,
} from "./similarity.ts";

/**
 * P5 masking (C20, specs/product/p5-privacy-law.md §1, the checklist this file follows):
 *
 *   eligible(case)        opted in, an adult, no sensitive condition, at least 6 months after surgery
 *   maskPool(pool, k)     the k-check: each case shown at the first generalisation level where at least k
 *                         cases of the pool are shown with the same combination, else hidden
 *   maskCount(x, n, k)    a summary count, banded when it (or what's left) is a small cell
 *
 * The pool is every eligible case of one hospital and one procedure, so a case is masked the same way for
 * every query: replies can't be intersected to undo a generalisation. Everything a viewer gets (which cases
 * are similar, the %, the phrases) is computed from the masked fields only (match.ts).
 */

/** k: every shown combination is shared by at least k − 1 others (p5-privacy-law.md §1). */
export const K = 5;

/** Cases newer than this are left out ("leave out cases less than 6–12 months old"). */
export const MIN_MONTHS = 6;

/** A past case as stored in `outcome_case`, parsed. It has no name, date, doctor or free text at all. */
export type OutcomeCase = {
  id: string;
  hospitalId: string;
  procedure: string;
  dxGroup: string;
  ageBand: AgeBand;
  sex: Sex;
  side: Side;
  kl: KlGrade | null;
  diabetes: boolean | null;
  hypertension: boolean | null;
  bmiBand: BmiBand | null;
  hba1cBand: Hba1cBand | null;
  /** Whole months since surgery. */
  monthsSince: number;
  progress: ProgressPoint[];
  /** A sensitive condition, or a medico-legal, VIP or staff case. */
  sensitive: boolean;
  /** Opted in, in a separate consent, to share their de-identified recovery. */
  consent: boolean;
  demo: boolean;
};

/**
 * ICD-10 3-character groups whose cases are never shown (p5-privacy-law.md §1: HIV Act s.8, Mental
 * Healthcare Act s.23, MTP Act s.5A, and good practice for the rest).
 */
export const SENSITIVE_GROUPS: readonly (readonly [string, string])[] = [
  ["A50", "A64"], // infections passed on sexually
  ["B20", "B24"], // HIV disease
  ["F01", "F99"], // mental illness, substance use, gender identity
  ["N96", "N98"], // infertility, assisted reproduction (IVF)
  ["O00", "O99"], // pregnancy, its termination, childbirth
  ["Q90", "Q99"], // chromosomal (genetic) conditions
  ["R75", "R75"], // inconclusive HIV test
  ["T74", "T76"], // abuse and maltreatment (assault, POCSO)
  ["X85", "Y09"], // assault
  ["Z21", "Z21"], // HIV without symptoms
  ["Z30", "Z39"], // contraception, pregnancy, reproduction
];

export function isSensitiveGroup(code: string): boolean {
  const c = code.trim().toUpperCase().slice(0, 3);
  return SENSITIVE_GROUPS.some(([lo, hi]) => c >= lo && c <= hi);
}

export type Exclusion = "no_consent" | "child" | "sensitive" | "recent";

/** Why a case can never be shown, or null when it may be. */
export function exclusion(c: OutcomeCase): Exclusion | null {
  if (!c.consent) return "no_consent";
  if (c.ageBand === "0-17") return "child";
  if (c.sensitive || isSensitiveGroup(c.dxGroup)) return "sensitive";
  if (!(c.monthsSince >= MIN_MONTHS)) return "recent";
  return null;
}

export const eligible = (c: OutcomeCase): boolean => exclusion(c) === null;

/** Time since surgery as a bucket: no dates are ever shown. */
export function sinceOf(monthsSince: number): "6m" | "1y" {
  return monthsSince >= 12 ? "1y" : "6m";
}

/**
 * The generalisation ladder, mildest first (R3.1). Each level includes the ones before it. Sex, the
 * diagnosis group and the procedure are never generalised: a case that still fails at the last level is
 * hidden.
 */
export const LADDER = [
  "exact",
  "drop_hba1c",
  "drop_bmi",
  "widen_age",
  "merge_side",
  "band_kl",
  "coarsen_time",
  "drop_comorbidities",
] as const;
export type Level = (typeof LADDER)[number];

/** What a case shows at one ladder level, time bucket included. */
export type ShownQi = ShownFeatures & { since: Since };

export function generalise(c: OutcomeCase, level: number): ShownQi {
  const at = (step: Level) => level >= LADDER.indexOf(step);
  return {
    ageBand: at("widen_age") ? widenAge(c.ageBand) : c.ageBand,
    sex: c.sex,
    dxGroup: c.dxGroup,
    side: at("merge_side") && c.side !== "both" ? "one" : c.side,
    kl: c.kl === null ? null : at("band_kl") ? klBand(c.kl) : c.kl,
    diabetes: at("drop_comorbidities") ? null : c.diabetes,
    hypertension: at("drop_comorbidities") ? null : c.hypertension,
    bmiBand: at("drop_bmi") ? null : c.bmiBand,
    hba1cBand: at("drop_hba1c") ? null : c.hba1cBand,
    since: at("coarsen_time") ? "6m+" : sinceOf(c.monthsSince),
  };
}

/** The combination a viewer sees, as one comparable string. */
export function qiKey(s: ShownQi): string {
  return JSON.stringify([
    s.ageBand,
    s.sex,
    s.dxGroup,
    s.side,
    s.kl,
    s.diabetes,
    s.hypertension,
    s.bmiBand,
    s.hba1cBand,
    s.since,
  ]);
}

export type Masked = { shown: ShownQi; level: number };

/**
 * The k-check (R3.1, C20). Walking up the ladder, the cases not yet placed are grouped by what they would
 * show at this level; a group is shown at this level when, with the cases already shown exactly that way, it
 * makes at least `k`. What is left after the last level is hidden (null). So every combination that is shown
 * is shown for at least `k` cases of the pool: a rare case is never shown in a combination of its own, even
 * one that generalises the combination of a big group (which would single it out).
 *
 * The pool must be the eligible cases of one hospital and one procedure. The result doesn't depend on the
 * pool's order, nor on who asks.
 */
export function maskPool(pool: readonly OutcomeCase[], k: number = K): Map<string, Masked | null> {
  const out = new Map<string, Masked | null>();
  /** Shown combination → how many cases are already shown as it. */
  const shownAs = new Map<string, number>();
  let left: readonly OutcomeCase[] = pool;
  for (let level = 0; level < LADDER.length && left.length; level++) {
    const groups = new Map<string, { shown: ShownQi; cases: OutcomeCase[] }>();
    for (const c of left) {
      const shown = generalise(c, level);
      const key = qiKey(shown);
      const group = groups.get(key);
      if (group) group.cases.push(c);
      else groups.set(key, { shown, cases: [c] });
    }
    const next: OutcomeCase[] = [];
    for (const [key, group] of groups) {
      const already = shownAs.get(key) ?? 0;
      if (group.cases.length + already < k) {
        next.push(...group.cases);
        continue;
      }
      for (const c of group.cases) out.set(c.id, { shown: { ...group.shown }, level });
      shownAs.set(key, already + group.cases.length);
    }
    left = next;
  }
  for (const c of left) out.set(c.id, null);
  return out;
}

/**
 * A summary count of `n` (n ≥ k): exact, unless it or what's left is a small cell (1 to k − 1), which is
 * banded ("fewer than 5", "more than n − 5"), as the CMS rule suppresses small cells and what they can be
 * derived from (R3.3).
 */
export function maskCount(x: number, n: number, k: number = K): MaskedCount {
  if (x <= 0) return { kind: "none" };
  if (x >= n) return { kind: "all" };
  if (x < k) return { kind: "fewer", k };
  if (n - x < k) return { kind: "most", m: n - k };
  return { kind: "exact", x };
}

/** A case's progress as shown: the 1-year point only when the shown time bucket says a year has passed. */
export function shownProgress(progress: readonly ProgressPoint[], since: Since): ProgressPoint[] {
  return progress.filter((p) => p.at !== "1y" || since === "1y");
}
