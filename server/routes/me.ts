import { Hono } from "hono";
import { ApiError, body, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { requirePatient } from "../auth/guard.ts";
import { createAccounts } from "../platform/accounts.ts";
import { NewProfile } from "../../shared/schemas/platform.ts";

/**
 * The patient app's API (CH-09): her account, her profiles and, per profile, her record. Every
 * `/me/patients/:pid/*` route calls `requireAccess` first (R3.1).
 */
export function meRoutes(d: Deps, _limits: Limits) {
  const r = new Hono();
  const accounts = createAccounts(d.db);

  const account = (accountId: string) => {
    const a = accounts.get(accountId);
    if (!a)
      throw new ApiError(401, "auth_required", "Please sign in first.", "Sign in with your phone number.");
    return a;
  };

  r.get("/me", (c) => c.json(accounts.me(account(requirePatient(c, d).accountId))));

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

  return r;
}
