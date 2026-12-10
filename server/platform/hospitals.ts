import { z } from "zod";
import type { Db } from "../db/connection.ts";
import type { Config } from "../config.ts";
import { nowIso } from "../db/repos.ts";
import type { Doctor, DoctorListItem, Hospital } from "../../shared/schemas/platform.ts";

/**
 * Hospitals and doctors (CH-09, B8). All are fictional and flagged `demo`. The env clinic and
 * doctor become `h-default` and `d-default` at every boot, so the Round 2 flows and the Hindi tour
 * keep working unchanged (B6): with no doctor signed in, everything is at the default hospital.
 */
export const DEFAULT_HOSPITAL_ID = "h-default";
export const DEFAULT_DOCTOR_ID = "d-default";

/**
 * Tokens stay unique per day across the deployment (`UNIQUE (visit_date, token_no)`). The default
 * hospital counts from 1; any other hospital takes its next token from 501 up.
 */
export const OTHER_HOSPITAL_FIRST_TOKEN = 501;

/** The default hospital is a fictional government district hospital (platform.md §5). */
const DEFAULT_PMJAY = {
  empanelled: ["general_medicine"],
  pilotNoReferral: false,
  desk: "Arogya Mitra desk, OPD block",
};

type HospitalRow = {
  id: string;
  name: string;
  kind: string;
  ownership: "private" | "public";
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  department: string | null;
  pmjay_json: string;
  demo: number;
};

type DoctorRow = {
  id: string;
  hospital_id: string;
  name: string;
  qualification: string | null;
  specialty: string | null;
  reg_no: string | null;
  languages_json: string;
  demo: number;
};

const JsonObject = z.record(z.string(), z.unknown());
const StrList = z.array(z.string());

/** Stored JSON that no longer parses reads as empty, so one bad row can't break a page. */
function parseJson<T>(text: string, schema: z.ZodType<T>, empty: T): T {
  try {
    const r = schema.safeParse(JSON.parse(text));
    return r.success ? r.data : empty;
  } catch {
    return empty;
  }
}

function toHospital(r: HospitalRow): Hospital {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    ownership: r.ownership,
    address: r.address,
    city: r.city,
    state: r.state,
    pincode: r.pincode,
    phone: r.phone,
    lat: r.lat,
    lng: r.lng,
    department: r.department,
    pmjay: parseJson(r.pmjay_json, JsonObject, {}),
    demo: r.demo === 1,
  };
}

function toDoctor(r: DoctorRow): Doctor {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    name: r.name,
    qualification: r.qualification,
    specialty: r.specialty,
    regNo: r.reg_no,
    languages: parseJson(r.languages_json, StrList, []),
    demo: r.demo === 1,
  };
}

/**
 * Writes `h-default` and `d-default` from the env (CH-09.R1.1). An existing row keeps its other
 * fields (PM-JAY facts, ownership), so a feature that set them is not undone at the next boot.
 */
export function ensureDefaults(db: Db, cfg: Config): void {
  const t = nowIso();
  db.prepare(
    `INSERT INTO hospital (id, name, kind, ownership, address, phone, department, pmjay_json, demo, created_at)
     VALUES (?, ?, 'hospital', 'public', ?, ?, ?, ?, 1, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, address = excluded.address, phone = excluded.phone,
       department = excluded.department`,
  ).run(
    DEFAULT_HOSPITAL_ID,
    cfg.CLINIC_NAME,
    cfg.CLINIC_ADDRESS,
    cfg.CLINIC_PHONE,
    cfg.CLINIC_DEPARTMENT,
    JSON.stringify(DEFAULT_PMJAY),
    t,
  );
  db.prepare(
    `INSERT INTO doctor (id, hospital_id, name, qualification, specialty, reg_no, languages_json, demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '[]', 1, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, qualification = excluded.qualification,
       specialty = excluded.specialty, reg_no = excluded.reg_no`,
  ).run(
    DEFAULT_DOCTOR_ID,
    DEFAULT_HOSPITAL_ID,
    cfg.DOCTOR_NAME,
    cfg.DOCTOR_QUALIFICATION,
    cfg.DOCTOR_SPECIALTY,
    cfg.DOCTOR_REG_NO,
    t,
  );
}

/** Who made a visit: its doctor, or for a visit from before CH-09 at the default hospital, the env doctor. */
export function visitDoctorId(visit: { hospitalId: string; doctorId: string | null }): string | null {
  return visit.doctorId ?? (visit.hospitalId === DEFAULT_HOSPITAL_ID ? DEFAULT_DOCTOR_ID : null);
}

export function createHospitals(db: Db) {
  const hospitals = {
    hospital(id: string): Hospital | null {
      const r = db.prepare("SELECT * FROM hospital WHERE id = ?").get(id) as HospitalRow | undefined;
      return r ? toHospital(r) : null;
    },
    doctor(id: string): Doctor | null {
      const r = db.prepare("SELECT * FROM doctor WHERE id = ?").get(id) as DoctorRow | undefined;
      return r ? toDoctor(r) : null;
    },
    /** Where a visit was made and by whom (visits from before CH-09: the default ones). */
    forVisit(visit: { hospitalId: string; doctorId: string | null }): {
      hospital: Hospital | null;
      doctor: Doctor | null;
    } {
      const doctorId = visitDoctorId(visit);
      return {
        hospital: hospitals.hospital(visit.hospitalId),
        doctor: doctorId ? hospitals.doctor(doctorId) : null,
      };
    },
    /** Every doctor, with the hospital's name: the demo sign-in list. Default hospital first. */
    doctors(): DoctorListItem[] {
      return (
        db
          .prepare(
            `SELECT d.id, d.name, d.specialty, d.hospital_id, h.name AS hospital_name FROM doctor d
             JOIN hospital h ON h.id = d.hospital_id
             ORDER BY d.hospital_id <> ?, h.name, d.name`,
          )
          .all(DEFAULT_HOSPITAL_ID) as {
          id: string;
          name: string;
          specialty: string | null;
          hospital_id: string;
          hospital_name: string;
        }[]
      ).map((r) => ({
        id: r.id,
        name: r.name,
        specialty: r.specialty,
        hospitalId: r.hospital_id,
        hospitalName: r.hospital_name,
      }));
    },
    /**
     * The next free token on `date` at a hospital: one after its highest in its own range (the
     * default 1–500, the others 501 up), skipping any number taken by another hospital that day.
     */
    nextToken(hospitalId: string, date: string): number {
      const [first, end] =
        hospitalId === DEFAULT_HOSPITAL_ID
          ? [1, OTHER_HOSPITAL_FIRST_TOKEN]
          : [OTHER_HOSPITAL_FIRST_TOKEN, 1e9];
      const top = db
        .prepare(
          "SELECT MAX(token_no) AS n FROM visit WHERE hospital_id = ? AND visit_date = ? AND token_no >= ? AND token_no < ?",
        )
        .get(hospitalId, date, first, end) as { n: number | null };
      let n = (top.n ?? first - 1) + 1;
      const taken = db.prepare("SELECT 1 FROM visit WHERE visit_date = ? AND token_no = ?");
      while (taken.get(date, n)) n++;
      return n;
    },
  };
  return hospitals;
}

export type Hospitals = ReturnType<typeof createHospitals>;
