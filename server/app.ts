import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { HTTPException } from "hono/http-exception";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { ApiError, type Deps } from "./http.ts";
import { log } from "./log.ts";
import { patientRoutes } from "./routes/patients.ts";
import { visitRoutes } from "./routes/visits.ts";
import { speechRoutes } from "./routes/speech.ts";
import { clearTourVisit, resetDemo } from "./db/seed.ts";
import { flowDictionary } from "../shared/clinical/formulary.ts";
import type { AppConfig } from "../shared/schemas/api.ts";

export function createApp(d: Deps, opts: { distDir: string; ready: () => boolean }) {
  const app = new Hono();

  app.use("*", async (c, next) => {
    const reqId = randomUUID().slice(0, 8);
    const started = performance.now();
    await next();
    c.header("x-request-id", reqId);
    c.header("x-content-type-options", "nosniff");
    c.header("referrer-policy", "same-origin");
    c.header("permissions-policy", "microphone=(self)");
    if (c.req.path.startsWith("/api/")) {
      log("info", "request", {
        reqId,
        method: c.req.method,
        path: c.req.path,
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

  const api = new Hono();
  api.get("/config", (c) => {
    const body: AppConfig = {
      llmMode: d.cfg.llmMode,
      sttProvider: d.cfg.sttProvider,
      tts: d.cfg.tts,
      defaultPatientLanguage: d.cfg.DEFAULT_PATIENT_LANGUAGE,
      demo: d.cfg.DEMO_MODE,
      clinic: {
        name: d.cfg.CLINIC_NAME,
        address: d.cfg.CLINIC_ADDRESS,
        phone: d.cfg.CLINIC_PHONE,
        department: d.cfg.CLINIC_DEPARTMENT,
      },
      doctor: {
        name: d.cfg.DOCTOR_NAME,
        qualification: d.cfg.DOCTOR_QUALIFICATION,
        regNo: d.cfg.DOCTOR_REG_NO,
        specialty: d.cfg.DOCTOR_SPECIALTY,
      },
    };
    return c.json(body);
  });
  api.post("/demo/reset", (c) => {
    if (!d.cfg.DEMO_MODE) throw new ApiError(404, "not_found", "Demo mode is off.", "Set DEMO_MODE=on.");
    resetDemo(d.repos);
    return c.json({ ok: true });
  });
  api.post("/demo/tour", (c) => {
    if (!d.cfg.DEMO_MODE) throw new ApiError(404, "not_found", "Demo mode is off.", "Set DEMO_MODE=on.");
    clearTourVisit(d.repos);
    return c.json({ ok: true });
  });
  api.route("/", speechRoutes(d));
  api.route("/", patientRoutes(d));
  api.route("/", visitRoutes(d));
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
