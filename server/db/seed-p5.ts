import type { Db } from "./connection.ts";
import type { ProgressPoint } from "../../shared/schemas/similar.ts";
import type { AgeBand, BmiBand, Hba1cBand, KlGrade, Sex } from "../../shared/similar/similarity.ts";
import type { Side } from "../../shared/record/procedures.ts";
import { BANYAN_TREE, GP } from "../../shared/demo/meenakshi.ts";

/**
 * CH-15 (P5 · patients like this one): this feature's demo data. Owned by CH-15.
 *
 * `server/db/seed.ts` calls it after `seedPlatform` (hospitals, doctors, Meenakshi and Karthik, from
 * `shared/demo/meenakshi.ts`), on an empty database, at a demo reset, and once on a database that lacks
 * the platform seed. Rules: delete this feature's own rows first, so a second call changes nothing; touch
 * only this feature's tables; fictional data only, marked demo. Its tables' foreign keys to core tables
 * cascade (CH-09 design, "Demo data").
 *
 * The cohort is synthetic (R7.1): 150 past knee replacements at Banyan Tree and 4 at City District, made by a
 * fixed-seed generator (mulberry32), so every run writes the same rows. Mostly women in their 60s and 70s
 * with knee osteoarthritis graded KL 3–4, diabetes in about 3 in 10 and high blood pressure in about half;
 * recovery mostly improves by 6 weeks, some slowly. A few had surgery less than 6 months ago (never shown),
 * a few have rheumatoid arthritis, and a few are flagged sensitive. All are marked demo and opted in.
 */

export type DemoCase = {
  id: string;
  hospitalId: string;
  procedure: "tkr";
  dxGroup: string;
  ageBand: AgeBand;
  sex: Sex;
  side: Side;
  features: {
    kl: KlGrade | null;
    diabetes: boolean | null;
    hypertension: boolean | null;
    bmiBand: BmiBand | null;
    hba1cBand: Hba1cBand | null;
  };
  progress: ProgressPoint[];
  monthsSince: number;
  sensitive: boolean;
  consent: boolean;
};

/** Small, fast and good enough for demo data; the same seed gives the same numbers on every machine. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED = 0xc415;
const AT = "2026-12-01T00:00:00.000Z";

/** One choice by weight: `pick(rand, [["F", 7], ["M", 3]])`. */
function pick<T>(rand: () => number, options: readonly (readonly [T, number])[]): T {
  const total = options.reduce((s, [, w]) => s + w, 0);
  let x = rand() * total;
  for (const [v, w] of options) {
    x -= w;
    if (x < 0) return v;
  }
  return options[options.length - 1]![0];
}

const WALKING = ["walker", "stick", "unaided"] as const;
const PAIN = ["severe", "moderate", "mild", "none"] as const;
const STAIRS = ["unable", "with_help", "independent"] as const;
const DAILY = ["needs_help", "some_help", "independent"] as const;

/** How far along each scale a typical recovery is at each interval (0 = the first step). */
const TYPICAL: Record<ProgressPoint["at"], { walking: number; pain: number; stairs: number; daily: number }> =
  {
    "2w": { walking: 0.3, pain: 0.8, stairs: 0.3, daily: 0.4 },
    "6w": { walking: 1.2, pain: 1.7, stairs: 1.0, daily: 1.2 },
    "3m": { walking: 1.7, pain: 2.2, stairs: 1.6, daily: 1.8 },
    "1y": { walking: 2.1, pain: 2.7, stairs: 2.1, daily: 2.2 },
  };

/**
 * Progress at the intervals reached, on the fixed scale. `pace` is how much faster (+) or slower (−) than
 * typical this patient recovered; no step ever goes back.
 */
function progressFor(rand: () => number, pace: number, monthsSince: number): ProgressPoint[] {
  const reached = (["2w", "6w", "3m", "1y"] as const).filter(
    (at) => monthsSince >= { "2w": 1, "6w": 2, "3m": 3, "1y": 12 }[at],
  );
  const last = { walking: 0, pain: 0, stairs: 0, daily: 0 };
  return reached.map((at) => {
    const step = (scale: keyof typeof last, size: number) => {
      const raw = Math.round(TYPICAL[at][scale] + pace + (rand() - 0.5) * 0.8);
      last[scale] = Math.max(last[scale], Math.min(size - 1, Math.max(0, raw)));
      return last[scale];
    };
    return {
      at,
      walking: WALKING[step("walking", 3)]!,
      pain: PAIN[step("pain", 4)]!,
      stairs: STAIRS[step("stairs", 3)]!,
      daily: DAILY[step("daily", 3)]!,
    };
  });
}

/** The synthetic cohort, the same on every call. */
export function demoCases(): DemoCase[] {
  const rand = mulberry32(SEED);
  const out: DemoCase[] = [];
  const make = (id: string, hospitalId: string, recent: boolean, ra: boolean): DemoCase => {
    const ageBand = ra
      ? pick<AgeBand>(rand, [
          ["50-59", 4],
          ["60-69", 4],
          ["40-49", 2],
        ])
      : pick<AgeBand>(rand, [
          ["60-69", 44],
          ["70+", 36],
          ["50-59", 15],
          ["40-49", 5],
        ]);
    const sex = pick<Sex>(
      rand,
      ra
        ? [
            ["F", 8],
            ["M", 2],
          ]
        : [
            ["F", 7],
            ["M", 3],
          ],
    );
    const side = pick<Side>(rand, [
      ["right", 46],
      ["left", 40],
      ["both", 14],
    ]);
    const kl = pick<KlGrade | null>(rand, [
      [4, 52],
      [3, 40],
      [2, 4],
      [null, 4],
    ]);
    const diabetes = rand() < (ageBand === "70+" ? 0.36 : 0.27);
    const hypertension = rand() < (ageBand === "70+" ? 0.6 : 0.45);
    const bmiBand = pick<BmiBand | null>(rand, [
      ["25-29.9", 42],
      ["30+", 30],
      ["18.5-24.9", 16],
      [null, 12],
    ]);
    const hba1cBand = diabetes
      ? pick<Hba1cBand | null>(rand, [
          ["7-8.9", 45],
          ["lt7", 25],
          ["9+", 15],
          [null, 15],
        ])
      : rand() < 0.15
        ? "lt7"
        : null;
    const monthsSince = recent ? 1 + Math.floor(rand() * 5) : 6 + Math.floor(rand() * 31);
    // Slower with age, obesity, diabetes and rheumatoid arthritis; a few recover slowly whatever their picture.
    const pace =
      (rand() - 0.5) * 1.1 +
      (ageBand === "70+" ? -0.25 : ageBand === "50-59" || ageBand === "40-49" ? 0.2 : 0) +
      (bmiBand === "30+" ? -0.2 : 0) +
      (diabetes ? -0.15 : 0) +
      (ra ? -0.3 : 0) +
      (rand() < 0.12 ? -0.8 : 0);
    return {
      id,
      hospitalId,
      procedure: "tkr",
      dxGroup: ra ? "M06" : "M17",
      ageBand,
      sex,
      side,
      features: { kl: ra && kl === null ? 3 : kl, diabetes, hypertension, bmiBand, hba1cBand },
      progress: progressFor(rand, pace, monthsSince),
      monthsSince,
      sensitive: false,
      consent: true,
    };
  };
  for (let i = 1; i <= 150; i++) {
    const c = make(`oc-${String(i).padStart(3, "0")}`, BANYAN_TREE.id, i % 15 === 0, i % 19 === 7);
    // Three are flagged sensitive (a staff member, a VIP, a medico-legal case): stored, never shown.
    out.push(i % 50 === 25 ? { ...c, sensitive: true } : c);
  }
  for (let i = 1; i <= 4; i++) out.push(make(`oc-cd-${i}`, GP.hospitalId, false, false));
  return out;
}

export function seed(db: Db): void {
  db.prepare("DELETE FROM outcome_case WHERE demo = 1").run();
  const hospitals = new Set(
    (db.prepare("SELECT id FROM hospital").all() as { id: string }[]).map((r) => r.id),
  );
  const insert = db.prepare(
    `INSERT INTO outcome_case (id, hospital_id, procedure, dx_group, age_band, sex, side, features_json, progress_json,
       months_since, sensitive, consent, demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  );
  for (const c of demoCases()) {
    if (!hospitals.has(c.hospitalId)) continue;
    insert.run(
      c.id,
      c.hospitalId,
      c.procedure,
      c.dxGroup,
      c.ageBand,
      c.sex,
      c.side,
      JSON.stringify(c.features),
      JSON.stringify(c.progress),
      c.monthsSince,
      c.sensitive ? 1 : 0,
      c.consent ? 1 : 0,
      AT,
    );
  }
}
