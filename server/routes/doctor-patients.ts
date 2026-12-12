import { Hono } from "hono";
import { notFound, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { scopeHospitalId } from "../auth/guard.ts";
import { istDay } from "../../shared/time/days.ts";
import type { PatientListItem, SessionItem } from "../../shared/schemas/doctor-patients.ts";

/**
 * CH-18 (the doctor's patients), mounted under `/api` by `server/app.ts`. A hospital sees its own patients and
 * its own visits only: another hospital's notes come through her share (C18).
 *
 *   GET /doctor/patients?q=        this hospital's patients, last visit first; `q` matches name, phone or MRN
 *   GET /doctor/patients/:id       the patient and this hospital's sessions with her, newest first
 */
export function doctorPatientRoutes(d: Deps, _limits: Limits): Hono {
  const r = new Hono();

  r.get("/doctor/patients", (c) => {
    const hospitalId = scopeHospitalId(c, d);
    const today = istDay();
    const q = (c.req.query("q") ?? "").trim().toLowerCase().slice(0, 60);
    const rows = d.db
      .prepare(
        `SELECT patient_id, COUNT(*) AS n, MAX(visit_date) AS last_date,
                MAX(CASE WHEN visit_date = ? AND status IN ('waiting','in_consultation') THEN 1 ELSE 0 END) AS queued
         FROM visit WHERE hospital_id = ? GROUP BY patient_id ORDER BY last_date DESC LIMIT 500`,
      )
      .all(today, hospitalId) as { patient_id: string; n: number; last_date: string; queued: number }[];
    const patients = rows.flatMap((row): PatientListItem[] => {
      const patient = d.repos.patients.get(row.patient_id);
      if (!patient) return [];
      const hay = `${patient.name} ${patient.phone ?? ""} ${patient.mrn}`.toLowerCase();
      if (q && !hay.includes(q)) return [];
      return [{ patient, sessions: row.n, lastVisitDate: row.last_date, inQueueToday: row.queued === 1 }];
    });
    return c.json({ patients });
  });

  r.get("/doctor/patients/:id", (c) => {
    const hospitalId = scopeHospitalId(c, d);
    const patient = d.repos.patients.get(c.req.param("id"));
    const ids = patient
      ? (
          d.db
            .prepare(
              "SELECT id FROM visit WHERE patient_id = ? AND hospital_id = ? ORDER BY visit_date DESC, token_no DESC",
            )
            .all(patient.id, hospitalId) as { id: string }[]
        ).map((x) => x.id)
      : [];
    if (!patient || !ids.length) throw notFound("Patient");
    const sessions = ids.flatMap((id): SessionItem[] => {
      const visit = d.repos.visits.get(id);
      if (!visit) return [];
      const note = d.repos.notes.tryGet(id)?.note;
      return [
        {
          visit,
          chiefComplaint: note?.chiefComplaint ?? null,
          diagnosis: note?.diagnosis.map((x) => x.text) ?? [],
          rxCount: note?.plan.rx.length ?? 0,
        },
      ];
    });
    return c.json({ patient, sessions });
  });

  return r;
}
