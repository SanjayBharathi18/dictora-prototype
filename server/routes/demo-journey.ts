import { Hono } from "hono";
import { ApiError, type Deps } from "../http.ts";
import { log } from "../log.ts";
import { afterSurgery } from "../db/seed-journey.ts";
import type { AfterSurgeryResult } from "../../shared/demo/knee-journey.ts";

/**
 * The knee journey's time skip, demo mode only: `POST /api/demo/journey/after-surgery`. No screen calls
 * it (the patient app's Demo steps box is gone); the journey test, the screenshot script and the film use it.
 * Changing data follows the rule of `/api/demo/reset`: on a hosted deployment only the demo team, with the admin
 * code (`isAdmin`, the same constant-time check, passed in by app.ts).
 */
export function demoJourneyRoutes(d: Deps, isAdmin: (sent: string | undefined) => boolean): Hono {
  const r = new Hono();
  const demoOnly = () => {
    if (!d.cfg.DEMO_MODE) throw new ApiError(404, "not_found", "Demo mode is off.", "Set DEMO_MODE=on.");
  };

  r.post("/demo/journey/after-surgery", (c) => {
    demoOnly();
    if (d.cfg.hosted && !isAdmin(c.req.header("x-demo-admin"))) {
      throw new ApiError(
        403,
        "admin_only",
        "Only the demo team can change this shared demo.",
        "Ask the team, or run Dictora locally to use the demo steps freely.",
      );
    }
    const res = afterSurgery(d);
    if (!res) {
      throw new ApiError(
        409,
        "demo_patient_missing",
        "The demo patient is missing.",
        "Reset the demo data, then try After surgery again.",
      );
    }
    log("info", "demo_after_surgery", { changed: res.changed, visits: res.visits.length });
    const body: AfterSurgeryResult = res;
    return c.json(body);
  });

  return r;
}
