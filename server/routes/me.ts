import { Hono, type Context } from "hono";
import { ApiError, body, deadline, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { requireAccess, requirePatient } from "../auth/guard.ts";
import { createAccounts } from "../platform/accounts.ts";
import { createRecord, visitInstructions } from "../platform/record.ts";
import { log } from "../log.ts";
import { maskedPhone, normalizePhone } from "../../shared/patient/phone.ts";
import { LangCode } from "../../shared/schemas/api.ts";
import {
  FamilyInvite,
  HiddenPatch,
  MePatch,
  NewProfile,
  ProfilePatch,
  type Profile,
} from "../../shared/schemas/platform.ts";

/** Instructions finish within this, LLM and translation together: under the client's 30 s. */
const INSTRUCTIONS_EXTRA_MS = 5000;

/**
 * The patient app's API (CH-09): her account, her profiles and, per profile, her record. Every
 * `/me/patients/:pid/*` route calls `requireAccess` first (R3.1). Only `self` changes who sees what:
 * hiding, and adding or removing family (C18).
 */
export function meRoutes(d: Deps, limits: Limits) {
  const r = new Hono();
  const accounts = createAccounts(d.db);
  const record = createRecord(d);

  const account = (accountId: string) => {
    const a = accounts.get(accountId);
    if (!a)
      throw new ApiError(401, "auth_required", "Please sign in first.", "Sign in with your phone number.");
    return a;
  };

  /** The profile behind `:pid`, after the access check. */
  const access = (c: Context): { accountId: string; profile: Profile } => {
    const pid = c.req.param("pid") ?? "";
    const { accountId } = requireAccess(c, d, pid);
    return { accountId, profile: accounts.profile(accountId, pid)! };
  };

  const selfOnly = (p: Profile, what: string): void => {
    if (p.role !== "self")
      throw new ApiError(403, "forbidden", `Only she can ${what}.`, "Ask her to do it from her own phone.");
  };

  /** `?lang=` when given (400 if unknown), else the account's own language, else hers. */
  const langOf = (c: Context, accountId: string, p: Profile): LangCode => {
    const q = c.req.query("lang");
    if (q) {
      const l = LangCode.safeParse(q);
      if (!l.success)
        throw new ApiError(400, "invalid_query", "Unknown language.", "Pick a language from the list.");
      return l.data;
    }
    return accounts.out(account(accountId)).uiLanguage ?? p.language;
  };

  const visitNotFound = () =>
    new ApiError(404, "not_found", "Visit not found.", "Go back to the record and open it again.");

  r.get("/me", (c) => c.json(accounts.me(account(requirePatient(c, d).accountId))));

  r.patch("/me", async (c) => {
    const a = account(requirePatient(c, d).accountId);
    const { uiLanguage } = await body(c, MePatch);
    accounts.setUiLanguage(a.id, uiLanguage);
    return c.json(accounts.me(account(a.id)));
  });

  // She registers herself: a patient with the account's phone, linked as `self` (R2.5).
  r.post("/me/patients", async (c) => {
    const a = account(requirePatient(c, d).accountId);
    const input = await body(c, NewProfile);
    const created = d.db.transaction(() => {
      const p = d.repos.patients.create({
        ...input,
        phone: a.phone,
        abhaNumber: null,
        allergies: [],
        chronic: [],
      });
      accounts.signIn(a.phone); // links her new profile, and any other with her number, as `self`
      return p;
    })();
    return c.json(accounts.profile(a.id, created.id), 201);
  });

  // Her language (R3.4): what the app speaks to her. Family may set it for her.
  r.patch("/me/patients/:pid", async (c) => {
    const { accountId, profile } = access(c);
    const { preferredLanguage } = await body(c, ProfilePatch);
    d.repos.patients.update(profile.patientId, { preferredLanguage });
    return c.json(accounts.profile(accountId, profile.patientId));
  });

  r.get("/me/patients/:pid/record", (c) => {
    const { accountId, profile } = access(c);
    return c.json({ profile, entries: record.timeline(profile.patientId, langOf(c, accountId, profile)) });
  });

  r.get("/me/patients/:pid/visits/:vid", (c) => {
    const { accountId, profile } = access(c);
    const v = record.visit(profile.patientId, c.req.param("vid"), langOf(c, accountId, profile));
    if (!v) throw visitNotFound();
    return c.json(v);
  });

  // The visit's instructions in her language: the same faithful path as the take-home page (C5).
  r.get("/me/patients/:pid/visits/:vid/instructions", async (c) => {
    const { accountId, profile } = access(c);
    limits.ai(c);
    const lang = langOf(c, accountId, profile);
    const visit = d.repos.visits.get(c.req.param("vid"));
    if (!visit || visit.patientId !== profile.patientId || visit.status !== "done") throw visitNotFound();
    if (!d.repos.notes.get(visit.id)?.locked)
      throw new ApiError(
        409,
        "not_confirmed",
        "These instructions are not final yet.",
        "Ask the doctor or the pharmacist.",
      );
    const out = await visitInstructions(
      d,
      visit,
      lang,
      deadline(c, d.cfg.LLM_TIMEOUT_MS + INSTRUCTIONS_EXTRA_MS),
    );
    return c.json({ text: out.text, mode: out.mode });
  });

  // Hiding (R4.4): only she decides what doctors she shares with see (C18).
  r.patch("/me/patients/:pid/visits/:vid", async (c) => {
    const { profile } = access(c);
    selfOnly(profile, "hide a visit");
    const { hidden } = await body(c, HiddenPatch);
    const v = record.confirmedVisit(profile.patientId, c.req.param("vid"));
    if (!v) throw visitNotFound();
    d.repos.visits.setHidden(v.id, hidden);
    return c.json({ ok: true });
  });

  r.patch("/me/patients/:pid/items/:iid", async (c) => {
    const { profile } = access(c);
    selfOnly(profile, "hide a record item");
    const { hidden } = await body(c, HiddenPatch);
    if (!record.setItemHidden(profile.patientId, c.req.param("iid"), hidden))
      throw new ApiError(
        404,
        "not_found",
        "Record item not found.",
        "Go back to the record and open it again.",
      );
    return c.json({ ok: true });
  });

  r.get("/me/patients/:pid/family", (c) => {
    const { profile } = access(c);
    return c.json({ members: accounts.family(profile.patientId) });
  });

  // Family (R3.2): she adds a phone with a relation, after her recorded yes (C4).
  r.post("/me/patients/:pid/family", async (c) => {
    const { accountId, profile } = access(c);
    selfOnly(profile, "add family");
    const input = await body(c, FamilyInvite);
    if (!input.consent.given)
      throw new ApiError(
        400,
        "consent_required",
        "She has to say yes before anyone is added.",
        "Ask her, in her language, and record her answer.",
      );
    const phone = normalizePhone(input.phone);
    if (!phone)
      throw new ApiError(
        400,
        "invalid_body",
        "That is not a 10-digit mobile number.",
        "Type the 10 digits of the mobile number, e.g. 98450 12345.",
      );
    if (phone === account(accountId).phone)
      throw new ApiError(400, "invalid_body", "That is her own number.", "Type the family member's number.");
    const member = accounts.invite(profile.patientId, phone, input.relation, input.consent, accountId);
    d.repos.audit.add(
      null,
      "family_added",
      { patientId: profile.patientId, member, relation: input.relation, method: input.consent.method },
      `account:${accountId}`,
    );
    log("info", "family_added", { phone: maskedPhone(phone) });
    return c.json({ ok: true });
  });

  // She removes a member: their access ends at once (R3.3).
  r.post("/me/patients/:pid/family/:accountId/remove", (c) => {
    const { accountId, profile } = access(c);
    selfOnly(profile, "remove family");
    const member = c.req.param("accountId");
    if (!accounts.remove(profile.patientId, member))
      throw new ApiError(404, "not_found", "No such family member.", "Reload the family list.");
    d.repos.audit.add(
      null,
      "family_removed",
      { patientId: profile.patientId, member },
      `account:${accountId}`,
    );
    return c.json({ ok: true });
  });

  return r;
}
