import { ApiError, type Deps } from "../http.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { log } from "../log.ts";
import { nowIso } from "../db/repos.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import { PROCEDURES, type ProcedureId } from "../../shared/record/procedures.ts";
import {
  CaseFeaturesJson,
  ProgressPoint,
  type P5NoticeInput,
  type SimilarResult,
} from "../../shared/schemas/similar.ts";
import { featureRows, herFeatures, type PlannedFor } from "../../shared/similar/features.ts";
import { jointOf } from "../../shared/similar/explain.ts";
import { eligible, K, type OutcomeCase } from "../../shared/similar/masking.ts";
import { matchCases } from "../../shared/similar/match.ts";
import { AGE_BANDS, SEXES, type AgeBand, type Sex } from "../../shared/similar/similarity.ts";
import { isChild, loadRecord, type Audience, type Planned } from "./features.ts";

/**
 * P5 · patients like this one (CH-15): one reply for her app and for the doctor's panel (`SimilarResult`).
 *
 *   her yes to the notice (C4) ─▶ the procedure (planned, or the doctor's) ─▶ the hospital ─▶ its cases
 *     ─▶ her features ─▶ matchCases (k-check, shown fields only) ─▶ reply + audit
 *
 * Both audiences need her stored yes; a child is never compared. Every reply is audited without names or
 * words. Codes and phrase keys only: each view says them in its own language.
 */

/** The notice she answers; a new version asks again. */
export const NOTICE_VERSION = 1;

export type SimilarInput = {
  patientId: string;
  audience: Audience;
  lang: LangCode;
  /** The doctor's hospital; for her, the one she picked (`?hospitalId=`) or null to choose. */
  hospitalId: string | null;
  /** The doctor's choice, or her `?procedure=`; null = the one planned in her notes. */
  procedure: ProcedureId | null;
  /** For the audit log: `account:<id>` or `doctor`. */
  actor: string;
};

type CaseRow = {
  id: string;
  hospital_id: string;
  procedure: string;
  dx_group: string;
  age_band: string;
  sex: string;
  side: string;
  features_json: string;
  progress_json: string;
  months_since: number;
  sensitive: number;
  consent: number;
  demo: number;
};

const SIDES = ["right", "left", "both"] as const;

/** A stored case, checked; a row that doesn't parse is left out (and logged without its content). */
function toCase(r: CaseRow): OutcomeCase | null {
  try {
    const f = CaseFeaturesJson.safeParse(JSON.parse(r.features_json));
    const p = ProgressPoint.array().safeParse(JSON.parse(r.progress_json));
    const ageBand = AGE_BANDS.find((b) => b === r.age_band);
    const sex = SEXES.find((s) => s === r.sex);
    const side = SIDES.find((s) => s === r.side);
    if (!f.success || !p.success || !ageBand || !sex || !side) return null;
    return {
      id: r.id,
      hospitalId: r.hospital_id,
      procedure: r.procedure,
      dxGroup: r.dx_group,
      ageBand: ageBand as AgeBand,
      sex: sex as Sex,
      side,
      kl: f.data.kl,
      diabetes: f.data.diabetes,
      hypertension: f.data.hypertension,
      bmiBand: f.data.bmiBand,
      hba1cBand: f.data.hba1cBand,
      monthsSince: r.months_since,
      progress: p.data,
      sensitive: r.sensitive === 1,
      consent: r.consent === 1,
      demo: r.demo === 1,
    };
  } catch {
    return null;
  }
}

export function createSimilar(d: Deps) {
  const hospitals = createHospitals(d.db);

  const pool = (hospitalId: string, procedure: ProcedureId): OutcomeCase[] => {
    const rows = d.db
      .prepare("SELECT * FROM outcome_case WHERE hospital_id = ? AND procedure = ? ORDER BY id")
      .all(hospitalId, procedure) as CaseRow[];
    const cases = rows.map(toCase);
    const bad = cases.filter((c) => c === null).length;
    if (bad) log("warn", "p5_case_unreadable", { hospitalId, procedure, count: bad });
    return cases.filter((c): c is OutcomeCase => c !== null);
  };

  /** Hospitals holding eligible cases of this procedure, most first (names only leave this file). */
  const withCases = (procedure: ProcedureId): { id: string; n: number }[] => {
    const rows = d.db
      .prepare("SELECT * FROM outcome_case WHERE procedure = ? ORDER BY hospital_id, id")
      .all(procedure) as CaseRow[];
    const n = new Map<string, number>();
    for (const r of rows) {
      const c = toCase(r);
      if (c && eligible(c)) n.set(c.hospitalId, (n.get(c.hospitalId) ?? 0) + 1);
    }
    return [...n]
      .map(([id, count]) => ({ id, n: count }))
      .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));
  };

  const similar = {
    /** Her answer to the current notice, or null when she hasn't answered it. */
    notice(patientId: string): "yes" | "no" | null {
      const r = d.db.prepare("SELECT version, answer FROM p5_notice WHERE patient_id = ?").get(patientId) as
        { version: number; answer: "yes" | "no" } | undefined;
      return r && r.version >= NOTICE_VERSION ? r.answer : null;
    },

    /** Stores her answer (said or tapped, by her or recorded by family), and audits it without her words. */
    saveNotice(patientId: string, input: P5NoticeInput, byAccount: string, role: string): void {
      d.db
        .prepare(
          `INSERT INTO p5_notice (patient_id, version, answer, method, heard, language, by_account, answered_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (patient_id) DO UPDATE SET version = excluded.version, answer = excluded.answer,
             method = excluded.method, heard = excluded.heard, language = excluded.language,
             by_account = excluded.by_account, answered_at = excluded.answered_at`,
        )
        .run(
          patientId,
          NOTICE_VERSION,
          input.answer,
          input.method,
          input.heard,
          input.language,
          byAccount,
          nowIso(),
        );
      d.repos.audit.add(
        null,
        "p5_notice",
        { patientId, answer: input.answer, method: input.method, role, version: NOTICE_VERSION },
        `account:${byAccount}`,
      );
    },

    result(input: SimilarInput): SimilarResult {
      const loaded = loadRecord(d, input.patientId, input.audience, input.lang);
      if (!loaded)
        throw new ApiError(404, "not_found", "Patient not found.", "Go back and open her record again.");
      const { record, planned } = loaded;
      const answer = similar.notice(input.patientId);
      const view = input.audience === "patient" ? d.cfg.P5_PATIENT_VIEW : "cases";
      const out: SimilarResult = {
        status: "ok",
        audience: input.audience,
        view,
        k: K,
        procedure: null,
        procedures: [],
        hospital: null,
        hospitals: [],
        notice: { version: NOTICE_VERSION, answer },
        features: [],
        summary: null,
        cases: [],
        someHidden: false,
        // "Demo data: synthetic patients" on every state in demo mode, else when the data is demo (C9).
        labels: { demo: d.cfg.DEMO_MODE, deidentified: true },
      };
      const done = (status: SimilarResult["status"], shown = 0): SimilarResult => {
        d.repos.audit.add(
          null,
          "p5_query",
          {
            patientId: input.patientId,
            audience: input.audience,
            hospitalId: out.hospital?.id ?? null,
            procedure: out.procedure?.id ?? null,
            status,
            shown,
          },
          input.actor,
        );
        return { ...out, status };
      };

      // A child is never compared, and isn't asked (decision 5).
      if (isChild(record.ageYears)) return done("excluded");

      // The procedure: hers is one planned in her notes; the doctor may pick any curated one.
      const plannedIds = planned.map((p) => p.id);
      out.procedures =
        input.audience === "doctor"
          ? PROCEDURES.map((p) => ({ id: p.id, planned: plannedIds.includes(p.id) }))
          : planned.map((p) => ({ id: p.id, planned: true }));
      if (input.audience === "patient" && input.procedure && !plannedIds.includes(input.procedure))
        throw new ApiError(
          400,
          "invalid_query",
          "That procedure isn't planned in your notes.",
          "Pick one from the list.",
        );
      const id = input.procedure ?? plannedIds[0] ?? null;
      const plan: Planned | null = planned.find((p) => p.id === id) ?? null;
      if (!id) return done("no_procedure");
      out.procedure = plan
        ? { id, side: plan.side, from: "record", sourceText: plan.sourceText, label: plan.label }
        : { id, side: null, from: "doctor", sourceText: null, label: null };

      // The hospital: the doctor's; for her, the one she picked, else the planning visit's when it holds at
      // least k eligible cases, else the one with the most. Counts stay here: the list has names only.
      const ranked = withCases(id);
      if (input.audience === "patient") {
        const listed = [plan?.hospitalId, ...ranked.map((h) => h.id)].filter(
          (h, i, all): h is string => !!h && all.indexOf(h) === i,
        );
        out.hospitals = listed.flatMap((h) => {
          const x = hospitals.hospital(h);
          return x ? [{ id: x.id, name: x.name }] : [];
        });
      }
      let hospitalId: string | null = null;
      let from: NonNullable<SimilarResult["hospital"]>["from"] = "doctor";
      if (input.audience === "doctor") hospitalId = input.hospitalId;
      else if (input.hospitalId) [hospitalId, from] = [input.hospitalId, "chosen"];
      else if (plan && ranked.some((h) => h.id === plan.hospitalId && h.n >= K))
        [hospitalId, from] = [plan.hospitalId, "planning_visit"];
      else if (ranked[0]) [hospitalId, from] = [ranked[0].id, "has_cases"];
      else if (plan) [hospitalId, from] = [plan.hospitalId, "planning_visit"];
      const hospital = hospitalId ? hospitals.hospital(hospitalId) : null;
      if (hospitalId && !hospital)
        throw new ApiError(404, "not_found", "Hospital not found.", "Pick a hospital from the list.");
      if (!hospital) return done("no_hospital");
      out.hospital = { id: hospital.id, name: hospital.name, demo: hospital.demo, from };
      out.labels = { demo: d.cfg.DEMO_MODE || hospital.demo, deidentified: true };

      // Her yes comes before her record is compared with anyone's (C4).
      if (answer === null) return done(input.audience === "patient" ? "notice_required" : "notice_pending");
      if (answer === "no") return done("declined");

      const cases = pool(hospital.id, id);
      out.labels = { demo: out.labels.demo || cases.some((c) => c.demo), deidentified: true };
      const forProcedure: PlannedFor = out.procedure;
      const her = herFeatures(record, forProcedure);
      out.features = featureRows(her, jointOf(id));
      const m = matchCases(her.features, cases, { joint: jointOf(id) });
      if (m.status === "too_few") return done("too_few");
      out.summary = m.summary;
      out.cases = view === "cases" ? m.cases : [];
      out.someHidden = m.someHidden;
      return done("ok", out.cases.length);
    },
  };
  return similar;
}
