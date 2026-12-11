import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { HTTPException } from "hono/http-exception";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { ApiError, type Deps } from "./http.ts";
import { log } from "./log.ts";
import { bodyLimits, CSP, sameOriginWrites } from "./hardening.ts";
import { createLimits } from "./guard.ts";
import { patientRoutes } from "./routes/patients.ts";
import { visitRoutes } from "./routes/visits.ts";
import { speechRoutes } from "./routes/speech.ts";
import { authRoutes } from "./routes/auth.ts";
import { meRoutes } from "./routes/me.ts";
import { p4ShareRoutes } from "./routes/p4-share.ts";
import { p4SourcesRoutes } from "./routes/p4-sources.ts";
import { p2AssistantRoutes } from "./routes/p2-assistant.ts";
import { p3CoverRoutes } from "./routes/p3-cover.ts";
import { p1NearbyRoutes } from "./routes/p1-nearby.ts";
import { p5SimilarRoutes } from "./routes/p5-similar.ts";
import { demoJourneyRoutes } from "./routes/demo-journey.ts";
import { doctorSession } from "./auth/guard.ts";
import { ensureDefaults } from "./platform/hospitals.ts";
import { prepareTour, resetDemo } from "./db/seed.ts";
import { flowDictionary } from "../shared/clinical/formulary.ts";
import type { AppConfig, TourStart } from "../shared/schemas/api.ts";

/** Constant-time check of the demo admin code. No code configured = nobody is admin. */
function isDemoAdmin(sent: string | undefined, code: string): boolean {
  if (!code || !sent) return false;
  const a = Buffer.from(sent);
  const b = Buffer.from(code);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createApp(d: Deps, opts: { distDir: string; ready: () => boolean }) {
  const app = new Hono();
  // The env clinic and doctor are the default hospital and doctor, at every boot (CH-09.R1.1).
  ensureDefaults(d.db, d.cfg);

  app.use("*", async (c, next) => {
    const reqId = randomUUID().slice(0, 8);
    const started = performance.now();
    await next();
    c.header("x-request-id", reqId);
    c.header("x-content-type-options", "nosniff");
    c.header("referrer-policy", "same-origin");
    c.header("permissions-policy", "microphone=(self)");
    c.header("content-security-policy", CSP);
    c.header("x-frame-options", "DENY");
    if (d.cfg.hosted) c.header("strict-transport-security", "max-age=15552000");
    if (c.req.path.startsWith("/api/")) {
      log("info", "request", {
        reqId,
        method: c.req.method,
        // Share codes and record-access ids are bearer secrets: never log them (BUG-007, hard rule 9).
        path: c.req.path
          .replace(/^\/api\/share\/[^/]+/, "/api/share/***")
          .replace(/^\/api\/record-access\/(?!claim$)[^/]+/, "/api/record-access/***"),
        status: c.res.status,
        ms: Math.round(performance.now() - started),
        llmMode: d.cfg.llmMode,
      });
    }
  });

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json(
        { error: { code: err.code, message: err.message, hint: err.hint, ...err.extra } },
        err.status,
        err.headers,
      );
    }
    if (err instanceof HTTPException) {
      return c.json({ error: { code: "http_error", message: err.message, hint: "Try again." } }, err.status);
    }
    log("error", "unhandled", { message: err instanceof Error ? err.message : String(err) });
    return c.json(
      {
        error: {
          code: "server_error",
          message: "Something went wrong on the server.",
          hint: "Try again. Your draft is kept.",
        },
      },
      500,
    );
  });

  app.get("/healthz", (c) => c.json({ ok: true }));
  app.get("/readyz", (c) => (opts.ready() ? c.json({ ok: true }) : c.json({ ok: false }, 503)));
  app.get("/flow-dictionary.txt", (c) => c.text(flowDictionary()));

  const publicHost = (() => {
    try {
      return new URL(d.cfg.publicUrl).host;
    } catch {
      return null;
    }
  })();
  app.use("/api/*", sameOriginWrites({ hosted: d.cfg.hosted, publicHost }));
  app.use("/api/*", bodyLimits());

  const api = new Hono();
  api.get("/config", (c) => {
    // A signed-in demo doctor's hospital and name replace the env clinic and doctor (CH-09.R1.4).
    const signed = doctorSession(c, d);
    const body: AppConfig = {
      llmMode: d.cfg.llmMode,
      sttProvider: d.cfg.sttProvider,
      tts: d.cfg.tts,
      defaultPatientLanguage: d.cfg.DEFAULT_PATIENT_LANGUAGE,
      demo: d.cfg.DEMO_MODE,
      hosted: d.cfg.hosted,
      publicUrl: d.cfg.hosted ? d.cfg.publicUrl : null,
      clinic: signed
        ? {
            name: signed.hospital.name,
            address: signed.hospital.address ?? "",
            phone: signed.hospital.phone ?? "",
            department: signed.hospital.department ?? signed.doctor.specialty ?? "",
          }
        : {
            name: d.cfg.CLINIC_NAME,
            address: d.cfg.CLINIC_ADDRESS,
            phone: d.cfg.CLINIC_PHONE,
            department: d.cfg.CLINIC_DEPARTMENT,
          },
      doctor: signed
        ? {
            name: signed.doctor.name,
            qualification: signed.doctor.qualification ?? "",
            regNo: signed.doctor.regNo ?? "",
            specialty: signed.doctor.specialty ?? "",
          }
        : {
            name: d.cfg.DOCTOR_NAME,
            qualification: d.cfg.DOCTOR_QUALIFICATION,
            regNo: d.cfg.DOCTOR_REG_NO,
            specialty: d.cfg.DOCTOR_SPECIALTY,
          },
      signedInDoctor: signed
        ? {
            id: signed.doctor.id,
            name: signed.doctor.name,
            hospitalId: signed.hospital.id,
            hospitalName: signed.hospital.name,
          }
        : null,
    };
    return c.json(body);
  });
  api.post("/demo/reset", (c) => {
    if (!d.cfg.DEMO_MODE) throw new ApiError(404, "not_found", "Demo mode is off.", "Set DEMO_MODE=on.");
    // On a shared public link one visitor must not wipe everyone else's session (BUG-064).
    if (d.cfg.hosted && !isDemoAdmin(c.req.header("x-demo-admin"), d.cfg.DEMO_ADMIN_CODE)) {
      throw new ApiError(
        403,
        "admin_only",
        "Only the demo team can reset this shared demo.",
        "Ask the team, or run Dictora locally to reset freely.",
      );
    }
    resetDemo(d);
    return c.json({ ok: true });
  });
  api.post("/demo/tour", (c) => {
    if (!d.cfg.DEMO_MODE) throw new ApiError(404, "not_found", "Demo mode is off.", "Set DEMO_MODE=on.");
    const tour = prepareTour(d.repos);
    if (!tour) {
      throw new ApiError(
        409,
        "demo_patient_missing",
        "The demo patient is missing.",
        "Reset the demo data, then start the tour again.",
      );
    }
    const body: TourStart = tour;
    return c.json(body);
  });
  const limits = createLimits(d.cfg);
  api.route("/", authRoutes(d, limits));
  api.route("/", meRoutes(d, limits));
  api.route("/", speechRoutes(d, limits));
  api.route("/", patientRoutes(d, limits));
  api.route("/", visitRoutes(d, limits));
  // The platform features (CH-10 to CH-15), each in its own file, mounted once here (CH-09 scaffold).
  api.route("/", p4ShareRoutes(d, limits));
  api.route("/", p4SourcesRoutes(d, limits));
  api.route("/", p2AssistantRoutes(d, limits));
  api.route("/", p3CoverRoutes(d, limits));
  api.route("/", p1NearbyRoutes(d, limits));
  api.route("/", p5SimilarRoutes(d, limits));
  // The knee journey's demo steps (CH-16): demo mode only; hosted, the reset's admin code.
  api.route(
    "/",
    demoJourneyRoutes(d, (sent) => isDemoAdmin(sent, d.cfg.DEMO_ADMIN_CODE)),
  );
  api.all("*", () => {
    throw new ApiError(404, "not_found", "No such API route.", "Check the URL.");
  });
  app.route("/api", api);

  if (existsSync(opts.distDir)) {
    app.use("/*", serveStatic({ root: opts.distDir }));
    app.get("*", serveStatic({ path: `${opts.distDir}/index.html` }));
  }
  return app;
}
