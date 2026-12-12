import { Hono } from "hono";
import { ApiError, type Deps } from "../http.ts";
import { log } from "../log.ts";
import { afterSurgery, journeyStatus } from "../db/seed-journey.ts";
import type { AfterSurgeryResult, JourneyStatus } from "../../shared/demo/knee-journey.ts";

/**
 * The knee journey's demo steps (CH-16.R2), demo mode only. Changing data follows the rule of
 * `/api/demo/reset`: on a hosted deployment only the demo team, with the admin code (`isAdmin`, the same
 * constant-time check, passed in by app.ts).
 */
export function demoJourneyRoutes(d: Deps, isAdmin: (sent: string | undefined) => boolean): Hono {
  const r = new Hono();
  const demoOnly = () => {
    if (!d.cfg.DEMO_MODE) throw new ApiError(404, "not_found", "Demo mode is off.", "Set DEMO_MODE=on.");
  };

  r.get("/demo/journey", (c) => {
    demoOnly();
    const body: JourneyStatus = { afterSurgery: journeyStatus(d) };
    return c.json(body);
  });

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
