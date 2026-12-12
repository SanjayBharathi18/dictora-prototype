import type { Patient, Visit } from "./api.ts";

/** CH-18: what `GET /api/doctor/patients` and `GET /api/doctor/patients/:id` answer. */
export type PatientListItem = {
  patient: Patient;
  sessions: number;
  lastVisitDate: string | null;
  inQueueToday: boolean;
};

export type SessionItem = {
  visit: Visit;
  chiefComplaint: string | null;
  diagnosis: string[];
  rxCount: number;
};
