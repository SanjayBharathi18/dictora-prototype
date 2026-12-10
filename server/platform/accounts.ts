import { randomUUID } from "node:crypto";
import type { Db } from "../db/connection.ts";
import { nowIso } from "../db/repos.ts";
import { maskedPhone } from "../../shared/patient/phone.ts";
import { LangCode } from "../../shared/schemas/api.ts";
import type { Account, Me, Profile, Role } from "../../shared/schemas/platform.ts";

/**
 * Phone accounts and the profiles they reach (CH-09.R2, R3). An account is a phone number; it reaches
 * a patient through `account_patient`, as `self` (her own number) or `family` (she added it). A
 * removed family link stays, with `removed_at`, and gives no access.
 */
type AccountRow = { id: string; phone: string; ui_language: string | null };

type ProfileRow = {
  id: string;
  name: string;
  age_years: number | null;
  sex: "M" | "F" | "O" | null;
  preferred_language: string;
  role: Role;
  relation: string | null;
};

export type Access = { role: Role; relation: string | null };

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

function toProfile(r: ProfileRow): Profile {
  const lang = LangCode.safeParse(r.preferred_language);
  return {
    patientId: r.id,
    name: r.name,
    firstName: firstName(r.name),
    ageYears: r.age_years,
    sex: r.sex,
    language: lang.success ? lang.data : "hi-IN",
    role: r.role,
    relation: r.relation,
  };
}

export function createAccounts(db: Db) {
  const accounts = {
    get(id: string): AccountRow | null {
      return (
        (db.prepare("SELECT id, phone, ui_language FROM account WHERE id = ?").get(id) as AccountRow) ?? null
      );
    },
    byPhone(phone: string): AccountRow | null {
      return (
        (db.prepare("SELECT id, phone, ui_language FROM account WHERE phone = ?").get(phone) as AccountRow) ??
        null
      );
    },
    /** The account for a (normalised) phone, made if it is new. */
    ensure(phone: string): AccountRow {
      db.prepare(
        "INSERT INTO account (id, phone, created_at) VALUES (?, ?, ?) ON CONFLICT (phone) DO NOTHING",
      ).run(randomUUID(), phone, nowIso());
      return accounts.byPhone(phone)!;
    },
    /**
     * Signs a phone in: makes the account if new and links as `self` every patient with that phone
     * who is not linked to it yet (R2.3). A link the account already has keeps its role.
     */
    signIn(phone: string): AccountRow {
      return db.transaction(() => {
        const a = accounts.ensure(phone);
        const link = db.prepare(
          `INSERT INTO account_patient (account_id, patient_id, role, created_at) VALUES (?, ?, 'self', ?)
           ON CONFLICT (account_id, patient_id) DO NOTHING`,
        );
        for (const p of db.prepare("SELECT id FROM patient WHERE phone = ?").all(phone) as { id: string }[])
          link.run(a.id, p.id, nowIso());
        return a;
      })();
    },
    out(a: AccountRow): Account {
      const lang = LangCode.safeParse(a.ui_language);
      return { id: a.id, phoneMasked: maskedPhone(a.phone), uiLanguage: lang.success ? lang.data : null };
    },
    /** The profiles an account reaches now: her own first, then family, by name. */
    profiles(accountId: string): Profile[] {
      return (
        db
          .prepare(
            `SELECT p.id, p.name, p.age_years, p.sex, p.preferred_language, ap.role, ap.relation
             FROM account_patient ap JOIN patient p ON p.id = ap.patient_id
             WHERE ap.account_id = ? AND ap.removed_at IS NULL
             ORDER BY ap.role = 'family', p.name`,
          )
          .all(accountId) as ProfileRow[]
      ).map(toProfile);
    },
    profile(accountId: string, patientId: string): Profile | null {
      return accounts.profiles(accountId).find((p) => p.patientId === patientId) ?? null;
    },
    me(a: AccountRow): Me {
      return { account: accounts.out(a), profiles: accounts.profiles(a.id) };
    },
    /** The account's live access to a patient, or null (none, or removed). */
    access(accountId: string, patientId: string): Access | null {
      return (
        (db
          .prepare(
            "SELECT role, relation FROM account_patient WHERE account_id = ? AND patient_id = ? AND removed_at IS NULL",
          )
          .get(accountId, patientId) as Access | undefined) ?? null
      );
    },
  };
  return accounts;
}

export type Accounts = ReturnType<typeof createAccounts>;
