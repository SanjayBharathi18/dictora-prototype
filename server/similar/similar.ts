import { ApiError, type Deps } from "../http.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { log } from "../log.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import { PROCEDURES, type ProcedureId } from "../../shared/record/procedures.ts";
import { CaseFeaturesJson, ProgressPoint, type SimilarResult } from "../../shared/schemas/similar.ts";
import { featureRows, herFeatures, type PlannedFor } from "../../shared/similar/features.ts";
import { jointOf } from "../../shared/similar/explain.ts";
import { K, type OutcomeCase } from "../../shared/similar/masking.ts";
import { matchCases } from "../../shared/similar/match.ts";
import { AGE_BANDS, SEXES, type AgeBand, type Sex } from "../../shared/similar/similarity.ts";
import { isChild, loadRecord } from "./features.ts";

/**
 * P5, patients like this one: the doctor's panel on a record she shared with him (`SimilarResult`).
 * It is for doctors only; her app has no such screen.
 *
 *   the procedure (planned in her notes, or the doctor's pick) ─▶ the doctor's hospital ─▶ its cases
 *     ─▶ her features ─▶ matchCases (k-check, shown fields only) ─▶ reply + audit
 *
 * Her yes to the share lets him compare her record; a no she gave to the old one-time notice still stands. A
 * child is never compared. Every reply is audited without names or words. Codes and phrase keys only: the
 * panel says them in English.
 */

export type SimilarInput = {
  patientId: string;
  /** The language of the source labels. */
  lang: LangCode;
  /** The doctor's hospital; null for a guest. */
  hospitalId: string | null;
  /** The doctor's pick; null = the one planned in her notes. */
  procedure: ProcedureId | null;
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

  /** A no she gave to the one-time notice her app used to ask (`p5_notice`): nothing is compared. */
  const refused = (patientId: string): boolean => {
    const no = d.db.prepare("SELECT 1 FROM p5_notice WHERE patient_id = ? AND answer = 'no'").get(patientId);
    return no !== undefined;
  };

  return {
    result(input: SimilarInput): SimilarResult {
      const loaded = loadRecord(d, input.patientId, input.lang);
      if (!loaded)
        throw new ApiError(404, "not_found", "Patient not found.", "Go back and open her record again.");
      const { record, planned } = loaded;
      const out: SimilarResult = {
        status: "ok",
        k: K,
        procedure: null,
        procedures: [],
        hospital: null,
        features: [],
        summary: null,
        cases: [],
        someHidden: false,
        // "Demo data: synthetic patients" on every state in demo mode, else when the data is demo.
        labels: { demo: d.cfg.DEMO_MODE, deidentified: true },
      };
      const done = (status: SimilarResult["status"], shown = 0): SimilarResult => {
        d.repos.audit.add(
          null,
          "p5_query",
          {
            patientId: input.patientId,
            hospitalId: out.hospital?.id ?? null,
            procedure: out.procedure?.id ?? null,
            status,
            shown,
          },
          "doctor",
        );
        return { ...out, status };
      };

      // A child is never compared.
      if (isChild(record.ageYears)) return done("excluded");

      // The procedure: the doctor's pick from the curated list, else the one planned in her notes.
      const plannedIds = planned.map((p) => p.id);
      out.procedures = PROCEDURES.map((p) => ({ id: p.id, planned: plannedIds.includes(p.id) }));
      const id = input.procedure ?? plannedIds[0] ?? null;
      const plan: PlannedFor | null = planned.find((p) => p.id === id) ?? null;
      if (!id) return done("no_procedure");
      out.procedure = plan
        ? { id, side: plan.side, from: "record", sourceText: plan.sourceText, label: plan.label }
        : { id, side: null, from: "doctor", sourceText: null, label: null };

      // The hospital: the doctor's own (a guest has none). Past patients are compared within it only.
      const hospital = input.hospitalId ? hospitals.hospital(input.hospitalId) : null;
      if (input.hospitalId && !hospital)
        throw new ApiError(404, "not_found", "Hospital not found.", "Sign in again and reopen her record.");
      if (!hospital) return done("no_hospital");
      out.hospital = { id: hospital.id, name: hospital.name, demo: hospital.demo };
      out.labels = { demo: d.cfg.DEMO_MODE || hospital.demo, deidentified: true };

      if (refused(input.patientId)) return done("declined");

      const cases = pool(hospital.id, id);
      out.labels = { demo: out.labels.demo || cases.some((c) => c.demo), deidentified: true };
      const forProcedure: PlannedFor = out.procedure;
      const her = herFeatures(record, forProcedure);
      out.features = featureRows(her, jointOf(id));
      const m = matchCases(her.features, cases, { joint: jointOf(id) });
      if (m.status === "too_few") return done("too_few");
      out.summary = m.summary;
      out.cases = m.cases;
      out.someHidden = m.someHidden;
      return done("ok", out.cases.length);
    },
  };
}
