import { z } from "zod";
import { LangCode } from "./api.ts";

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

/** `POST /api/auth/otp`. The number is normalised on the server (`normalizePhone`). */
export const OtpRequest = z.object({ phone: z.string().min(1).max(24) });

/** `POST /api/auth/verify`. A code that isn't 6 digits is a wrong try, not a bad request. */
export const OtpVerify = z.object({ phone: z.string().min(1).max(24), code: z.string().min(1).max(12) });

/** A phone account as the app sees it: never the full number. */
export const Account = z.object({
  id: z.string(),
  /** "98xxxxxx21" */
  phoneMasked: z.string(),
  /** The account's own interface language; null = each profile's language (R3.4). */
  uiLanguage: LangCode.nullable(),
});
export type Account = z.infer<typeof Account>;

export const Role = z.enum(["self", "family"]);
export type Role = z.infer<typeof Role>;

/** A patient an account can open: her own (`self`) or a family member's (`family`). */
export const Profile = z.object({
  patientId: z.string(),
  name: z.string(),
  firstName: z.string(),
  ageYears: z.number().nullable(),
  sex: z.enum(["M", "F", "O"]).nullable(),
  /** Her language: what the app speaks to her, and her visit instructions. */
  language: LangCode,
  role: Role,
  /** For `family`: how the account holder is related to her, e.g. "son". */
  relation: z.string().nullable(),
});
export type Profile = z.infer<typeof Profile>;

/** `GET /api/me`, and the reply of a successful `POST /api/auth/verify`. */
export const Me = z.object({ account: Account, profiles: z.array(Profile) });
export type Me = z.infer<typeof Me>;

/** `POST /api/me/patients`: she registers herself (R2.5). Her phone is the account's. */
export const NewProfile = z.object({
  name: z.string().trim().min(1).max(120),
  ageYears: z.number().int().min(0).max(130).nullable(),
  sex: z.enum(["M", "F", "O"]).nullable(),
  preferredLanguage: LangCode,
});
