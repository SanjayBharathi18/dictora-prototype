import { Hono } from "hono";
import type { Deps } from "../http.ts";
import type { Limits } from "../guard.ts";

/**
 * CH-15 (P5 · patients like this one): this feature's API. Owned by CH-15; empty until it is built (CH-09
 * scaffold).
 *
 * `server/app.ts` mounts this router once, under `/api`, after the core routes. Write the paths in full
 * (e.g. `/me/patients/:pid/similar`). Every `/me/patients/:pid/*` route calls `requireAccess(c, d, pid)`
 * from `server/auth/guard.ts` first; a doctor-side route calls `doctorSession` or `requireDoctor`. Build
 * this feature's own data access from `d.db` in `server/<feature>/`.
 */
export function p5SimilarRoutes(d: Deps, limits: Limits): Hono {
  const r = new Hono();
  return r;
}
