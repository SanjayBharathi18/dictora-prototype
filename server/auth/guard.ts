import type { Context } from "hono";
import { ApiError, type Deps } from "../http.ts";
import { createSessions, sessionToken } from "./sessions.ts";
import { createHospitals, DEFAULT_HOSPITAL_ID } from "../platform/hospitals.ts";
import { createAccounts } from "../platform/accounts.ts";
import type { Doctor, Hospital, Role } from "../../shared/schemas/platform.ts";

/**
 * Who is calling (CH-09). Routes ask here; nothing else reads the session cookies.
 *
 *   patientSession  the phone account signed in at this browser, or null
 *   requireAccess   that account's live access to a patient: 401 if nobody is signed in, then 403
 *   doctorSession   the demo doctor signed in at this browser, with their hospital, or null
 *   scopeHospitalId the hospital a doctor-side route works in: the signed-in doctor's, else h-default
 */

export function patientSession(c: Context, d: Deps): { accountId: string } | null {
  const s = createSessions(d.db).get(sessionToken(c, "patient"), "patient");
  if (!s?.accountId || !createAccounts(d.db).get(s.accountId)) return null;
  return { accountId: s.accountId };
}

/** The signed-in account, or 401 `auth_required`. */
export function requirePatient(c: Context, d: Deps): { accountId: string } {
  const s = patientSession(c, d);
  if (!s)
    throw new ApiError(401, "auth_required", "Please sign in first.", "Sign in with your phone number.");
  return s;
}

/**
 * Every `/api/me/patients/:pid/*` route calls this first (R3.1, C18): the account must have live
 * access to the patient, as `self` or as `family`. 401 when nobody is signed in, 403 otherwise.
 */
export function requireAccess(c: Context, d: Deps, pid: string): { accountId: string; role: Role } {
  const { accountId } = requirePatient(c, d);
  const access = createAccounts(d.db).access(accountId, pid);
  if (!access)
    throw new ApiError(
      403,
      "forbidden",
      "This profile is not shared with you.",
      "She can add your number as family from her own phone.",
    );
  return { accountId, role: access.role };
}

export function doctorSession(c: Context, d: Deps): { doctor: Doctor; hospital: Hospital } | null {
  const s = createSessions(d.db).get(sessionToken(c, "doctor"), "doctor");
  if (!s?.doctorId) return null;
  const hospitals = createHospitals(d.db);
  const doctor = hospitals.doctor(s.doctorId);
  const hospital = doctor ? hospitals.hospital(doctor.hospitalId) : null;
  return doctor && hospital ? { doctor, hospital } : null;
}

/** The signed-in demo doctor, or 401 `auth_required`: for routes only a doctor may use. */
export function requireDoctor(c: Context, d: Deps): { doctor: Doctor; hospital: Hospital } {
  const s = doctorSession(c, d);
  if (!s)
    throw new ApiError(
      401,
      "auth_required",
      "Sign in as a doctor first.",
      "Pick a doctor in the Demo sign-in list at the top.",
    );
  return s;
}

/** With no doctor signed in, every doctor-side route works at the default hospital, as before CH-09. */
export function scopeHospitalId(c: Context, d: Deps): string {
  return doctorSession(c, d)?.hospital.id ?? DEFAULT_HOSPITAL_ID;
}
