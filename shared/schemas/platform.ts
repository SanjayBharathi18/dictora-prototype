import { z } from "zod";

/**
 * Shapes of the patient-first platform (CH-09): hospitals and doctors, phone accounts and the
 * profiles they reach, the record timeline and today's doses. One schema per shape; the API
 * returns exactly these.
 */

export const Hospital = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.string(),
  ownership: z.enum(["private", "public"]),
  address: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  pincode: z.string().nullable(),
  phone: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  department: z.string().nullable(),
  /** PM-JAY facts for this (fictional) hospital: empanelled specialities, pilot flag, desk. CH-13 reads it. */
  pmjay: z.record(z.string(), z.unknown()),
  /** Fictional and labelled so (C9). */
  demo: z.boolean(),
});
export type Hospital = z.infer<typeof Hospital>;

export const Doctor = z.object({
  id: z.string(),
  hospitalId: z.string(),
  name: z.string(),
  qualification: z.string().nullable(),
  specialty: z.string().nullable(),
  regNo: z.string().nullable(),
  languages: z.array(z.string()),
  demo: z.boolean(),
});
export type Doctor = z.infer<typeof Doctor>;

/** One row of `GET /api/doctors` (the demo sign-in list). */
export const DoctorListItem = z.object({
  id: z.string(),
  name: z.string(),
  specialty: z.string().nullable(),
  hospitalId: z.string(),
  hospitalName: z.string(),
});
export type DoctorListItem = z.infer<typeof DoctorListItem>;

export const DoctorSignIn = z.object({ doctorId: z.string().min(1).max(64) });
