import { Hono } from "hono";
import { z } from "zod";
import { ApiError, body, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { readerLang, requireProfile } from "../auth/guard.ts";
import { createNearby } from "../nearby/pharmacies.ts";
import { HomeInput } from "../../shared/schemas/nearby.ts";

const VisitId = z.string().trim().min(1).max(100);

/**
 * CH-14 (P1 · my medicines nearby): this feature's API, mounted under `/api` by `server/app.ts`.
 *
 *   GET  /me/patients/:pid/home                  her home pincode
 *   PUT  /me/patients/:pid/home                  { pincode, method: voice | typed }: she or family sets it
 *   GET  /me/patients/:pid/nearby?visitId=&lang= her prescription ranked against the places near home
 *
 * Every route calls `requireAccess` first (401, then 403). No outbound call; nothing here is logged but the
 * request line, which has no pincode.
 */
export function p1NearbyRoutes(d: Deps, _limits: Limits): Hono {
  const r = new Hono();
  const nearby = createNearby(d);

  r.get("/me/patients/:pid/home", (c) => {
    const { profile } = requireProfile(c, d);
    return c.json(nearby.home(profile.patientId));
  });

  r.put("/me/patients/:pid/home", async (c) => {
    const { accountId, profile } = requireProfile(c, d);
    const input = await body(c, HomeInput);
    return c.json(nearby.setHome(profile.patientId, input, accountId));
  });

  r.get("/me/patients/:pid/nearby", (c) => {
    const { accountId, profile } = requireProfile(c, d);
    const lang = readerLang(c, d, accountId, profile);
    const q = c.req.query("visitId");
    let visitId: string | null = null;
    if (q !== undefined) {
      const v = VisitId.safeParse(q);
      if (!v.success)
        throw new ApiError(
          400,
          "invalid_query",
          "The prescription id is not valid.",
          "Pick one of her prescriptions.",
        );
      visitId = v.data;
    }
    const out = nearby.nearby(profile, visitId, lang);
    if (!out)
      throw new ApiError(
        404,
        "not_found",
        "Prescription not found.",
        "Pick one of her doctor-confirmed prescriptions.",
      );
    return c.json(out);
  });

  return r;
}
