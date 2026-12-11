import { randomUUID } from "node:crypto";
import type { Db } from "../db/connection.ts";
import { nowIso } from "../db/repos.ts";
import { maskedPhone } from "../../shared/patient/phone.ts";
import { LangCode } from "../../shared/schemas/api.ts";
import type {
  Account,
  FamilyInvite,
  FamilyMember,
  Me,
  Profile,
  Role,
} from "../../shared/schemas/platform.ts";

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
    /** The language an account reads a profile in: the one it picked, else hers. */
    language(accountId: string, profile: Profile): LangCode {
      const a = accounts.get(accountId);
      return (a ? accounts.out(a).uiLanguage : null) ?? profile.language;
    },
    setUiLanguage(accountId: string, lang: LangCode | null): void {
      db.prepare("UPDATE account SET ui_language = ? WHERE id = ?").run(lang, accountId);
    },
    /** Who else can open her profile: live family links, oldest first. */
    family(patientId: string): FamilyMember[] {
      return (
        db
          .prepare(
            `SELECT a.id, a.phone, ap.relation, ap.created_at FROM account_patient ap JOIN account a ON a.id = ap.account_id
             WHERE ap.patient_id = ? AND ap.role = 'family' AND ap.removed_at IS NULL ORDER BY ap.created_at, a.id`,
          )
          .all(patientId) as { id: string; phone: string; relation: string | null; created_at: string }[]
      ).map((r) => ({
        accountId: r.id,
        phoneMasked: maskedPhone(r.phone),
        relation: r.relation,
        since: r.created_at,
      }));
    },
    /**
     * Gives a phone `family` access to her profile, with her recorded yes (R3.2, C4). The phone's
     * account is made if new. A removed member invited again gets access back; an account that is
     * already hers (`self`) is left as it is. Returns the member's account id.
     */
    invite(
      patientId: string,
      phone: string,
      relation: string,
      consent: FamilyInvite["consent"],
      by: string,
    ): string {
      return db.transaction(() => {
        const member = accounts.ensure(phone);
        const at = nowIso();
        db.prepare(
          `INSERT INTO account_patient (account_id, patient_id, role, relation, consent_json, created_at)
           VALUES (?, ?, 'family', ?, ?, ?)
           ON CONFLICT (account_id, patient_id) DO UPDATE SET relation = excluded.relation,
             consent_json = excluded.consent_json, created_at = excluded.created_at, removed_at = NULL
           WHERE account_patient.role = 'family'`,
        ).run(member.id, patientId, relation, JSON.stringify({ ...consent, at, by }), at);
        return member.id;
      })();
    },
    /** Ends a family member's access at once (R3.3). False when there was no live family link. */
    remove(patientId: string, accountId: string): boolean {
      return (
        db
          .prepare(
            "UPDATE account_patient SET removed_at = ? WHERE patient_id = ? AND account_id = ? AND role = 'family' AND removed_at IS NULL",
          )
          .run(nowIso(), patientId, accountId).changes > 0
      );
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
