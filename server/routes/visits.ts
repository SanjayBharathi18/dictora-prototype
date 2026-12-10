import { Hono, type Context } from "hono";
import { z } from "zod";
import {
  AuditInput,
  ConfirmInput,
  ConsentInput,
  CreateVisitInput,
  InstructionsInput,
  LangCode,
  NotePut,
  SegmentInput,
  StructureInput,
} from "../../shared/schemas/api.ts";
import { ApiError, body, deadline, notFound, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { nowIso, todayIst } from "../db/repos.ts";
import { runStage } from "../ai/stage-runner.ts";
import { patientInstructions } from "../ai/instructions.ts";
import { blockingIssues } from "../../shared/clinical/gates.ts";
import { assertCaptureAllowed } from "../consent.ts";
import { refreshFlags } from "../../shared/clinical/stage-patch.ts";
import { summary } from "./patients.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import type { Visit } from "../../shared/schemas/api.ts";
import { doctorSession, scopeHospitalId } from "../auth/guard.ts";
import { createHospitals, DEFAULT_DOCTOR_ID, DEFAULT_HOSPITAL_ID } from "../platform/hospitals.ts";

/** Longest audit payload kept, as JSON. The app's own events are a few fields (BUG-081 d). */
const MAX_AUDIT_PAYLOAD_BYTES = 2048;

const AuditPost = AuditInput.refine(
  (a) => Buffer.byteLength(JSON.stringify(a.payload)) <= MAX_AUDIT_PAYLOAD_BYTES,
  { message: "Audit payload is over 2 KB.", path: ["payload"] },
);

/** An empty `status` is no filter; anything else must be a task status (BUG-081 b). */
const NursingQuery = z.object({
  status: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["pending", "done"]).optional()),
});

/** /ai/instructions finishes within this, LLM and translation together: under the client's 30 s. */
const INSTRUCTIONS_EXTRA_MS = 5000;

export function visitRoutes(d: Deps, limits: Limits) {
  const r = new Hono();
  const hospitals = createHospitals(d.db);

  /** A confirmed visit by its share code. The take-home page says "valid for 30 days", so it is. */
  function shareVisit(code: string): Visit {
    const v = d.repos.visits.byShareCode(code);
    if (!v) throw notFound("Instructions");
    if (v.confirmedAt && Date.now() - Date.parse(v.confirmedAt) > 30 * 86_400_000)
      throw new ApiError(404, "expired", "This link has expired.", "Ask the hospital for a new printout.");
    return v;
  }

  /** Patient instructions in one language; cached in the note once it is confirmed. */
  async function instructionsFor(
    visit: Visit,
    language: LangCode,
    signal: AbortSignal,
  ): Promise<{ text: string; mode: string }> {
    const patient = d.repos.patients.get(visit.patientId)!;
    const n = d.repos.notes.get(visit.id)!;
    const cached = n.locked ? n.note.patientInstructions[language] : undefined;
    if (cached) return { text: cached, mode: "cached" };
    const out = await patientInstructions({
      note: n.note,
      patient,
      doctorName: hospitals.forVisit(visit).doctor?.name ?? d.cfg.DOCTOR_NAME,
      language,
      llm: d.llm,
      speech: d.speech,
      live: d.cfg.llmMode === "live",
      system: d.prompts.instructions,
      signal,
    });
    if (n.locked) d.repos.notes.cacheInstructions(visit.id, language, out.text);
    return out;
  }

  const instructionsDeadline = (c: Context) => deadline(c, d.cfg.LLM_TIMEOUT_MS + INSTRUCTIONS_EXTRA_MS);

  r.get("/queue", (c) => {
    // No ?date= → every day's visits (newest day first); `date` in the reply is then today.
    // Stats are always for one day: today, or the day asked for (BUG-089).
    // Only the visits of the signed-in doctor's hospital; with no doctor, the default one (CH-09.R1.4).
    const today = todayIst();
    d.repos.visits.sweepNoShows(today);
    const hospitalId = scopeHospitalId(c, d);
    const date = c.req.query("date") || undefined;
    const visits = d.repos.visits.listByDate(date, undefined, hospitalId);
    return c.json({
      date: date ?? today,
      visits,
      // All days lists the latest visits only; `total` says how many there are (BUG-101).
      total: date ? visits.length : d.repos.visits.count(hospitalId),
      stats: d.repos.visits.stats(date ?? today, d.cfg.BASELINE_CONSULT_SEC, hospitalId),
      // The next free token today at this hospital, for the "Add patient" form (CH-09).
      nextToken: hospitals.nextToken(hospitalId, today),
    });
  });

  r.post("/visits", async (c) => {
    const input = await body(c, CreateVisitInput);
    const { patientId } = input;
    if (!d.repos.patients.get(patientId)) throw notFound("Patient");
    const today = todayIst();
    // The visit is the signed-in doctor's, at their hospital; with no doctor, the default ones (CH-09.R1.4).
    const signed = doctorSession(c, d);
    const at = {
      hospitalId: signed?.hospital.id ?? DEFAULT_HOSPITAL_ID,
      doctorId: signed?.doctor.id ?? DEFAULT_DOCTOR_ID,
    };
    const tokenNo = input.tokenNo ?? hospitals.nextToken(at.hospitalId, today);
    const existing = d.repos.visits.byToken(today, tokenNo);
    if (existing) {
      if (existing.patientId === patientId && existing.hospitalId === at.hospitalId) return c.json(existing);
      throw new ApiError(
        409,
        "token_taken",
        `Token ${tokenNo} is already used today.`,
        "Say or type a different token number.",
      );
    }
    return c.json(d.repos.visits.create(patientId, tokenNo, today, undefined, at), 201);
  });

  r.get("/visits/:id", (c) => {
    const visit = d.repos.visits.get(c.req.param("id"));
    if (!visit) throw notFound("Visit");
    // Her last visit at this hospital only: another hospital's notes come through her share (C18).
    const s = summary(d, visit.patientId, visit.hospitalId)!;
    const n = d.repos.notes.get(visit.id)!;
    return c.json({
      visit,
      patient: s.patient,
      lastVisit: s.lastVisit,
      note: n.note,
      version: n.version,
      locked: n.locked,
    });
  });

  r.post("/visits/:id/start", (c) => {
    const v = d.repos.visits.start(c.req.param("id"));
    if (!v) throw notFound("Visit");
    return c.json(v);
  });

  r.post("/visits/:id/consent", async (c) => {
    const input = await body(c, ConsentInput);
    const current = d.repos.visits.get(c.req.param("id"));
    if (!current) throw notFound("Visit");
    // A confirmed record keeps the consent it was made under (BUG-003, SV-25).
    if (current.status === "done")
      throw new ApiError(
        409,
        "locked",
        "This consultation is already confirmed.",
        "Consent can't change now.",
      );
    const v = d.repos.visits.setConsent(current.id, { ...input, at: nowIso() });
    if (!v) throw notFound("Visit");
    d.repos.audit.add(v.id, "consent", {
      given: input.given,
      method: input.method,
      language: input.language,
    });
    return c.json(v);
  });

  r.post("/visits/:id/segments", async (c) => {
    const segs = await body(c, z.array(SegmentInput).max(200));
    const id = c.req.param("id");
    const visit = d.repos.visits.get(id);
    if (!visit) throw notFound("Visit");
    assertCaptureAllowed(visit, "conversation"); // segments are the conversation transcript
    d.repos.segments.addMany(id, segs);
    return c.json({ ok: true, count: segs.length });
  });

  r.get("/visits/:id/segments", (c) => {
    const id = c.req.param("id");
    if (!d.repos.visits.get(id)) throw notFound("Visit");
    return c.json({ segments: d.repos.segments.list(id) });
  });

  r.put("/visits/:id/note", async (c) => {
    const { note, version } = await body(c, NotePut);
    const id = c.req.param("id");
    const res = d.repos.notes.put(id, note, version);
    if (!res.ok) {
      if (res.reason === "missing") throw notFound("Note");
      if (res.reason === "locked")
        throw new ApiError(409, "locked", "This note is already confirmed.", "Open the outputs instead.");
      const cur = d.repos.notes.get(id)!;
      throw new ApiError(
        409,
        "version_conflict",
        "The note changed in another tab.",
        "Reloading the latest version.",
        {
          version: cur.version,
        },
      );
    }
    return c.json({ version: res.version });
  });

  r.post("/visits/:id/audit", async (c) => {
    const { type, payload } = await body(c, AuditPost);
    const id = c.req.param("id");
    if (!d.repos.visits.get(id)) throw notFound("Visit");
    d.repos.audit.add(id, type, payload);
    return c.json({ ok: true });
  });

  r.post("/ai/structure", async (c) => {
    limits.ai(c);
    const input = await body(c, StructureInput);
    const visit = d.repos.visits.get(input.visitId);
    if (!visit) throw notFound("Visit");
    assertCaptureAllowed(visit, input.stage === "qa" ? "conversation" : "dictation");
    const patient = d.repos.patients.get(visit.patientId)!;
    const n = d.repos.notes.get(visit.id)!;
    // A confirmed note is final: nothing may be filed into it any more (BUG-028).
    if (n.locked)
      throw new ApiError(
        423,
        "locked",
        "This consultation is already confirmed.",
        "Open the outputs instead.",
      );
    const res = await runStage({
      stage: input.stage,
      text: input.text,
      scripted: input.scripted,
      mode: d.cfg.llmMode,
      patient,
      note: n.note,
      llm: d.llm,
      prompts: d.prompts,
      signal: deadline(c, d.cfg.LLM_TIMEOUT_MS + 2000),
    });
    const count = countItems(res.patch);
    d.repos.audit.add(visit.id, `${res.mode === "live" ? "ai" : res.mode}_fill`, {
      stage: input.stage,
      items: count,
    });
    d.repos.audit.add(visit.id, "dictation", {
      stage: input.stage,
      source: input.source,
      chars: input.text.length,
    });
    return c.json(res);
  });

  r.post("/ai/instructions", async (c) => {
    limits.ai(c);
    const { visitId, language } = await body(c, InstructionsInput);
    const visit = d.repos.visits.get(visitId);
    if (!visit) throw notFound("Visit");
    // The patient hears only what the doctor confirmed (BUG-076). No page asks before confirm.
    if (!d.repos.notes.get(visit.id)?.locked)
      throw new ApiError(
        409,
        "not_confirmed",
        "Patient instructions are made from the confirmed note.",
        "Confirm the consultation first.",
      );
    return c.json(await instructionsFor(visit, language, instructionsDeadline(c)));
  });

  r.post("/visits/:id/confirm", async (c) => {
    const id = c.req.param("id");
    const key = c.req.header("idempotency-key");
    if (key) {
      const prev = d.repos.idempotency.get(`confirm:${id}:${key}`);
      if (prev) return c.json(prev);
    }
    const { overrides, version } = await body(c, ConfirmInput);
    const visit = d.repos.visits.get(id);
    if (!visit) throw notFound("Visit");
    const patient = d.repos.patients.get(visit.patientId)!;
    const n = d.repos.notes.get(id)!;
    if (n.locked)
      throw new ApiError(409, "locked", "This consultation is already confirmed.", "Open the outputs.");
    // The doctor confirms the note they saw, not one changed since in another tab (BUG-091).
    if (version !== undefined && version !== n.version)
      throw new ApiError(
        409,
        "version_conflict",
        "The note changed in another tab or device after you last saw it.",
        "Reload the note, check it, then confirm again.",
        { version: n.version },
      );
    const note = structuredClone(n.note);
    const added: (typeof overrides)[number]["override"][] = [];
    for (const o of overrides) {
      const rx = note.plan.rx.find((x) => x.id === o.itemId);
      const same = (x: (typeof added)[number]) =>
        x.kind === o.override.kind && x.field === o.override.field && x.value === o.override.value;
      if (rx && !rx.overrides.some(same)) {
        rx.overrides.push(o.override);
        added.push(o.override);
      }
    }
    refreshFlags(note, { allergies: patient.allergies });
    const blocking = blockingIssues(note);
    if (blocking.length) {
      throw new ApiError(
        422,
        "blocked",
        "Some items need your check before confirming.",
        "Fix or accept each item listed.",
        {
          blocking,
        },
      );
    }
    const at = nowIso();
    // A visit never started has no consult time to record: null, not a made-up 1 s (BUG-077).
    const duration = visit.startedAt
      ? Math.max(1, Math.round((Date.parse(at) - Date.parse(visit.startedAt)) / 1000))
      : null;
    let response: unknown;
    d.repos.db.transaction(() => {
      // Override audits only for a confirm that went through (BUG-070).
      for (const o of added)
        d.repos.audit.add(id, "override", { kind: o.kind, field: o.field, reason: o.reason });
      d.repos.notes.forcePut(id, note, true);
      const code = d.repos.visits.confirm(id, at, duration);
      for (const o of note.plan.nursing) d.repos.nursing.create(id, o.id, o.details);
      d.repos.audit.add(id, "confirm", {
        rx: note.plan.rx.length,
        tests: note.plan.investigations.length,
        nursing: note.plan.nursing.length,
        duration,
      });
      response = {
        visit: d.repos.visits.get(id),
        shareCode: code,
        shareUrl: `${d.cfg.publicUrl}/patient/?code=${code}`,
      };
      if (key) d.repos.idempotency.put(`confirm:${id}:${key}`, response);
    })();
    return c.json(response);
  });

  r.get("/pharmacy", (c) => {
    const date = c.req.query("date") || todayIst(); // "?date=" is today too (BUG-081 a)
    const rows = d.repos.visits
      .listByDate(date, undefined, scopeHospitalId(c, d))
      .filter((q) => q.visit.status === "done")
      // One unreadable note is logged and left out; the board still shows everyone else (BUG-100).
      .flatMap((q) => {
        const n = d.repos.notes.tryGet(q.visit.id);
        return n ? [{ ...q, note: n.note }] : [];
      })
      .sort((a, b) => (b.visit.confirmedAt ?? "").localeCompare(a.visit.confirmedAt ?? ""));
    return c.json({ date, rows });
  });

  r.post("/visits/:id/mark", async (c) => {
    const { field } = await body(c, z.object({ field: z.enum(["dispensed", "teachback"]) }));
    const id = c.req.param("id");
    if (!d.repos.visits.get(id)) throw notFound("Visit");
    d.repos.visits.mark(id, field === "dispensed" ? "dispensed_at" : "teachback_at");
    return c.json(d.repos.visits.get(id));
  });

  r.get("/nursing", (c) => {
    const date = c.req.query("date") || todayIst(); // "?date=" is today too (BUG-081 a)
    const q = NursingQuery.safeParse({ status: c.req.query("status") });
    if (!q.success)
      throw new ApiError(400, "invalid_query", "Unknown task status.", "Use status=pending or status=done.");
    const { status } = q.data;
    const list = d.repos.nursing
      .list(date, scopeHospitalId(c, d))
      .filter((t) => !status || t.status === status);
    const tasks = list.map((t) => {
      const v = d.repos.visits.get(t.visitId)!;
      const p = d.repos.patients.get(v.patientId)!;
      return {
        ...t,
        tokenNo: v.tokenNo,
        patientName: p.name,
        allergies: p.allergies,
        ageYears: p.ageYears,
        sex: p.sex,
      };
    });
    return c.json({ date, tasks });
  });

  r.post("/nursing/:id/done", async (c) => {
    const { by } = await body(c, z.object({ by: z.string().min(1).max(60).default("Nurse") }));
    const id = c.req.param("id");
    if (!d.repos.nursing.exists(id)) throw notFound("Task"); // BUG-081 c
    // ok is false when the task was already done.
    return c.json({ ok: d.repos.nursing.done(id, by) });
  });

  // The take-home page works by share code only: no internal IDs or contact details (BUG-007).
  r.get("/share/:code", (c) => {
    const v = shareVisit(c.req.param("code"));
    const p = d.repos.patients.get(v.patientId)!;
    const n = d.repos.notes.get(v.id)!;
    // The visit's own hospital and doctor: for the default ones, the env clinic and doctor as before.
    const place = hospitals.forVisit(v);
    return c.json({
      firstName: p.name.split(" ")[0],
      tokenNo: v.tokenNo,
      date: v.visitDate,
      language: p.preferredLanguage,
      languages: LANGUAGES.map((l) => l.code),
      clinic: place.hospital?.name ?? d.cfg.CLINIC_NAME,
      doctor: place.doctor?.name ?? d.cfg.DOCTOR_NAME,
      instructions: n.note.patientInstructions,
      rx: n.note.plan.rx.map((x) => ({
        name: x.generic ?? x.drugSpoken,
        strength: x.strength,
        pattern: x.pattern,
        timing: x.timing,
        durationValue: x.durationValue,
        durationUnit: x.durationUnit,
        dose: x.dose,
        frequency: x.frequency,
      })),
    });
  });

  r.get("/share/:code/instructions", async (c) => {
    limits.ai(c);
    const lang = LangCode.safeParse(c.req.query("lang"));
    if (!lang.success)
      throw new ApiError(400, "invalid_query", "Unknown language.", "Pick a language from the list.");
    const v = shareVisit(c.req.param("code"));
    if (!d.repos.notes.get(v.id)?.locked)
      throw new ApiError(
        409,
        "not_confirmed",
        "These instructions are not final yet.",
        "Ask the doctor or the pharmacist.",
      );
    const out = await instructionsFor(v, lang.data, instructionsDeadline(c));
    return c.json({ text: out.text, cached: out.mode === "cached" });
  });

  return r;
}

function countItems(p: { stage: string } & Record<string, unknown>): number {
  let n = 0;
  for (const v of Object.values(p)) if (Array.isArray(v)) n += v.length;
  if (p.stage === "findings" && p["vitals"]) n += Object.keys(p["vitals"] as object).length;
  return n;
}
