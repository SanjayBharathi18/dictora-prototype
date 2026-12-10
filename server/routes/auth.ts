import { Hono } from "hono";
import { ApiError, body, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { clearSessionCookie, createSessions, sessionToken, setSessionCookie } from "../auth/sessions.ts";
import { DoctorSignIn } from "../../shared/schemas/platform.ts";

/**
 * Sign-in (CH-09). Doctors: a demo picker of fictional doctors, labelled "Demo sign-in", only with
 * DEMO_MODE=on (else 404): there is no real doctor login yet.
 */
export function authRoutes(d: Deps, _limits: Limits) {
  const r = new Hono();
  const hospitals = createHospitals(d.db);
  const sessions = createSessions(d.db);

  const demoOnly = (): void => {
    if (!d.cfg.DEMO_MODE)
      throw new ApiError(404, "not_found", "Demo doctor sign-in is off.", "Set DEMO_MODE=on to use it.");
  };

  r.get("/doctors", (c) => {
    demoOnly();
    return c.json({ doctors: hospitals.doctors() });
  });

  r.post("/auth/doctor", async (c) => {
    demoOnly();
    const { doctorId } = await body(c, DoctorSignIn);
    const doctor = hospitals.doctor(doctorId);
    const hospital = doctor ? hospitals.hospital(doctor.hospitalId) : null;
    if (!doctor || !hospital)
      throw new ApiError(404, "not_found", "No such doctor.", "Pick a doctor from the Demo sign-in list.");
    sessions.end(sessionToken(c, "doctor")); // one doctor per browser: the old session ends
    setSessionCookie(c, "doctor", sessions.start("doctor", { doctorId }), d.cfg.hosted);
    return c.json({ doctor, hospital });
  });

  r.post("/auth/doctor/logout", (c) => {
    sessions.end(sessionToken(c, "doctor"));
    clearSessionCookie(c, "doctor", d.cfg.hosted);
    return c.json({ ok: true });
  });

  return r;
}
