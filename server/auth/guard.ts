import type { Context } from "hono";
import type { Deps } from "../http.ts";
import { createSessions, sessionToken } from "./sessions.ts";
import { createHospitals, DEFAULT_HOSPITAL_ID } from "../platform/hospitals.ts";
import type { Doctor, Hospital } from "../../shared/schemas/platform.ts";

/**
 * Who is calling (CH-09). Routes ask here; nothing else reads the session cookies.
 *
 *   doctorSession   the demo doctor signed in at this browser, with their hospital, or null
 *   scopeHospitalId the hospital a doctor-side route works in: the signed-in doctor's, else h-default
 */

export function doctorSession(c: Context, d: Deps): { doctor: Doctor; hospital: Hospital } | null {
  const s = createSessions(d.db).get(sessionToken(c, "doctor"), "doctor");
  if (!s?.doctorId) return null;
  const hospitals = createHospitals(d.db);
  const doctor = hospitals.doctor(s.doctorId);
  const hospital = doctor ? hospitals.hospital(doctor.hospitalId) : null;
  return doctor && hospital ? { doctor, hospital } : null;
}

/** With no doctor signed in, every doctor-side route works at the default hospital, as before CH-09. */
export function scopeHospitalId(c: Context, d: Deps): string {
  return doctorSession(c, d)?.hospital.id ?? DEFAULT_HOSPITAL_ID;
}
