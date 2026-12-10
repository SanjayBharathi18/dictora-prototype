import { Hono, type Context } from "hono";
import { ApiError, body, createRateLimiter, type Deps } from "../http.ts";
import { clientIp, type Limits } from "../guard.ts";
import { log } from "../log.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { createAccounts } from "../platform/accounts.ts";
import { createOtp } from "../auth/otp.ts";
import { clearSessionCookie, createSessions, sessionToken, setSessionCookie } from "../auth/sessions.ts";
import { maskedPhone, normalizePhone } from "../../shared/patient/phone.ts";
import { DoctorSignIn, OtpRequest, OtpVerify } from "../../shared/schemas/platform.ts";

const TEN_MIN = 10 * 60_000;

/**
 * Sign-in (CH-09).
 *   Patients: phone + a 6-digit code (R2). There is no SMS provider: with DEMO_MODE=on the code comes
 *   back in the reply and the app shows it labelled "Demo code" (C9); with DEMO_MODE=off, 503.
 *   Doctors: a demo picker of fictional doctors, labelled "Demo sign-in", only with DEMO_MODE=on (else
 *   404): there is no real doctor login yet.
 * Logs carry a masked phone ("98xxxxxx21") and never a code.
 */
export function authRoutes(d: Deps, _limits: Limits) {
  const r = new Hono();
  const hospitals = createHospitals(d.db);
  const sessions = createSessions(d.db);
  const accounts = createAccounts(d.db);
  const otp = createOtp(d.db);
  // Code requests: 3 per phone and 20 per client in 10 minutes (R2.4). Code checks: 30 per client.
  const otpPerPhone = createRateLimiter(3, TEN_MIN);
  const otpPerClient = createRateLimiter(20, TEN_MIN);
  const verifyPerClient = createRateLimiter(30, TEN_MIN);

  const tooMany = (what: string) =>
    new ApiError(
      429,
      "rate_limited",
      `Too many ${what}.`,
      "Wait a few minutes and try again.",
      {},
      {
        "retry-after": "600",
      },
    );

  const phoneOf = (raw: string): string => {
    const phone = normalizePhone(raw);
    if (!phone)
      throw new ApiError(
        400,
        "invalid_body",
        "That is not a 10-digit mobile number.",
        "Type the 10 digits of the mobile number, e.g. 98450 12345.",
      );
    return phone;
  };

  const demoOnly = (): void => {
    if (!d.cfg.DEMO_MODE)
      throw new ApiError(404, "not_found", "Demo doctor sign-in is off.", "Set DEMO_MODE=on to use it.");
  };

  r.post("/auth/otp", async (c) => {
    const phone = phoneOf((await body(c, OtpRequest)).phone);
    if (!d.cfg.DEMO_MODE)
      throw new ApiError(
        503,
        "sms_unavailable",
        "Sign-in codes can't be sent: there is no SMS service yet.",
        "Use the demo link, where the code is shown on screen.",
      );
    if (!otpPerClient(clientIp(c, d.cfg.trustProxy))) throw tooMany("code requests");
    if (!otpPerPhone(phone)) throw tooMany("codes for this number");
    const { code, expiresInSec } = otp.issue(phone);
    log("info", "otp_issued", { phone: maskedPhone(phone), demo: true });
    return c.json({ ok: true, expiresInSec, demoCode: code });
  });

  r.post("/auth/verify", async (c) => {
    const input = await body(c, OtpVerify);
    const phone = phoneOf(input.phone);
    if (!verifyPerClient(clientIp(c, d.cfg.trustProxy))) throw tooMany("tries");
    const check = otp.check(phone, input.code);
    if (!check.ok) {
      log("info", "otp_failed", { phone: maskedPhone(phone), reason: check.reason });
      if (check.reason === "expired")
        throw new ApiError(400, "otp_expired", "This code has expired.", "Ask for a new code.");
      throw new ApiError(
        400,
        "otp_invalid",
        "That code is not right.",
        check.attemptsLeft > 0
          ? `Check the code and try again. ${check.attemptsLeft} ${check.attemptsLeft === 1 ? "try" : "tries"} left.`
          : "No tries left. Ask for a new code.",
        { attemptsLeft: check.attemptsLeft },
      );
    }
    const account = accounts.signIn(phone);
    endSession(c, "patient");
    setSessionCookie(c, "patient", sessions.start("patient", { accountId: account.id }), d.cfg.hosted);
    log("info", "signed_in", { phone: maskedPhone(phone) });
    return c.json(accounts.me(account));
  });

  r.post("/auth/logout", (c) => {
    endSession(c, "patient");
    clearSessionCookie(c, "patient", d.cfg.hosted);
    return c.json({ ok: true });
  });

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
    endSession(c, "doctor"); // one doctor per browser: the old session ends
    setSessionCookie(c, "doctor", sessions.start("doctor", { doctorId }), d.cfg.hosted);
    return c.json({ doctor, hospital });
  });

  r.post("/auth/doctor/logout", (c) => {
    endSession(c, "doctor");
    clearSessionCookie(c, "doctor", d.cfg.hosted);
    return c.json({ ok: true });
  });

  function endSession(c: Context, kind: "patient" | "doctor"): void {
    sessions.end(sessionToken(c, kind));
  }

  return r;
}
