import { Hono } from "hono";
import { z } from "zod";
import {
  AuditInput,
  ConfirmInput,
  ConsentInput,
  CreateVisitInput,
  InstructionsInput,
  NotePut,
  SegmentInput,
  StructureInput,
} from "../../shared/schemas/api.ts";
import { ApiError, body, createRateLimiter, notFound, type Deps } from "../http.ts";
import { nowIso, todayIst } from "../db/repos.ts";
import { runStage } from "../ai/stage-runner.ts";
import { patientInstructions } from "../ai/instructions.ts";
import { blockingIssues } from "../../shared/clinical/gates.ts";
import { refreshFlags } from "../../shared/clinical/stage-patch.ts";
import { summary } from "./patients.ts";

export function visitRoutes(d: Deps) {
  const r = new Hono();
  const aiLimit = createRateLimiter(40, 60_000);

  r.get("/queue", (c) => {
    // No ?date= → every day's visits (newest day first); `date` in the reply is then today.
    const date = c.req.query("date") || undefined;
    return c.json({
      date: date ?? todayIst(),
      visits: d.repos.visits.listByDate(date),
      stats: d.repos.visits.stats(date, d.cfg.BASELINE_CONSULT_SEC),
    });
  });

  r.post("/visits", async (c) => {
    const { patientId, tokenNo } = await body(c, CreateVisitInput);
    if (!d.repos.patients.get(patientId)) throw notFound("Patient");
    const today = todayIst();
    const existing = d.repos.visits.byToken(today, tokenNo);
    if (existing) {
      if (existing.patientId === patientId) return c.json(existing);
      throw new ApiError(
        409,
        "token_taken",
        `Token ${tokenNo} is already used today.`,
        "Say or type a different token number.",
      );
    }
    return c.json(d.repos.visits.create(patientId, tokenNo, today), 201);
  });

  r.get("/visits/:id", (c) => {
    const visit = d.repos.visits.get(c.req.param("id"));
    if (!visit) throw notFound("Visit");
    const s = summary(d, visit.patientId)!;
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
    const v = d.repos.visits.setConsent(c.req.param("id"), { ...input, at: nowIso() });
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
    if (!d.repos.visits.get(id)) throw notFound("Visit");
    for (const s of segs) d.repos.segments.add(id, s);
    return c.json({ ok: true, count: segs.length });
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
    const { type, payload } = await body(c, AuditInput);
    d.repos.audit.add(c.req.param("id"), type, payload);
    return c.json({ ok: true });
  });

  r.post("/ai/structure", async (c) => {
    if (!aiLimit(c.req.header("x-forwarded-for") ?? "local")) {
      throw new ApiError(429, "rate_limited", "Too many AI requests.", "Wait a few seconds and try again.");
    }
    const input = await body(c, StructureInput);
    const visit = d.repos.visits.get(input.visitId);
    if (!visit) throw notFound("Visit");
    const patient = d.repos.patients.get(visit.patientId)!;
    const n = d.repos.notes.get(visit.id)!;
    const res = await runStage({
      stage: input.stage,
      text: input.text,
      scripted: input.scripted,
      mode: d.cfg.llmMode,
      patient,
      note: n.note,
      llm: d.llm,
      prompts: d.prompts,
      signal: AbortSignal.timeout(d.cfg.LLM_TIMEOUT_MS + 2000),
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
    const { visitId, language } = await body(c, InstructionsInput);
    const visit = d.repos.visits.get(visitId);
    if (!visit) throw notFound("Visit");
    const patient = d.repos.patients.get(visit.patientId)!;
    const n = d.repos.notes.get(visitId)!;
    const cached = n.locked ? n.note.patientInstructions[language] : undefined;
    if (cached) return c.json({ text: cached, mode: "cached" });
    const out = await patientInstructions({
      note: n.note,
      patient,
      doctorName: d.cfg.DOCTOR_NAME,
      language,
      llm: d.llm,
      speech: d.speech,
      live: d.cfg.llmMode === "live",
      system: d.prompts.instructions,
    });
    if (n.locked) {
      const note = {
        ...n.note,
        patientInstructions: { ...n.note.patientInstructions, [language]: out.text },
      };
      d.repos.notes.forcePut(visitId, note, true);
    }
    return c.json(out);
  });

  r.post("/visits/:id/confirm", async (c) => {
    const id = c.req.param("id");
    const key = c.req.header("idempotency-key");
    if (key) {
      const prev = d.repos.idempotency.get(`confirm:${id}:${key}`);
      if (prev) return c.json(prev);
    }
    const { overrides } = await body(c, ConfirmInput);
    const visit = d.repos.visits.get(id);
    if (!visit) throw notFound("Visit");
    const patient = d.repos.patients.get(visit.patientId)!;
    const n = d.repos.notes.get(id)!;
    if (n.locked)
      throw new ApiError(409, "locked", "This consultation is already confirmed.", "Open the outputs.");
    const note = structuredClone(n.note);
    for (const o of overrides) {
      const rx = note.plan.rx.find((x) => x.id === o.itemId);
      if (rx && !rx.overrides.some((x) => x.kind === o.override.kind && x.field === o.override.field)) {
        rx.overrides.push(o.override);
        d.repos.audit.add(id, "override", {
          kind: o.override.kind,
          field: o.override.field,
          reason: o.override.reason,
        });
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
    const started = visit.startedAt ? Date.parse(visit.startedAt) : Date.parse(at);
    const duration = Math.max(1, Math.round((Date.parse(at) - started) / 1000));
    let response: unknown;
    d.repos.db.transaction(() => {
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
    const date = c.req.query("date") ?? todayIst();
    const rows = d.repos.visits
      .listByDate(date)
      .filter((q) => q.visit.status === "done")
      .map((q) => ({ ...q, note: d.repos.notes.get(q.visit.id)!.note }))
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
    const date = c.req.query("date") ?? todayIst();
    const tasks = d.repos.nursing.list(date).map((t) => {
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
    const ok = d.repos.nursing.done(c.req.param("id"), by);
    return c.json({ ok });
  });

  r.get("/share/:code", (c) => {
    const v = d.repos.visits.byShareCode(c.req.param("code"));
    if (!v) throw notFound("Instructions");
    const p = d.repos.patients.get(v.patientId)!;
    const n = d.repos.notes.get(v.id)!;
    return c.json({
      firstName: p.name.split(" ")[0],
      tokenNo: v.tokenNo,
      date: v.visitDate,
      language: p.preferredLanguage,
      clinic: d.cfg.CLINIC_NAME,
      doctor: d.cfg.DOCTOR_NAME,
      visitId: v.id,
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

  return r;
}

function countItems(p: { stage: string } & Record<string, unknown>): number {
  let n = 0;
  for (const v of Object.values(p)) if (Array.isArray(v)) n += v.length;
  if (p.stage === "findings" && p["vitals"]) n += Object.keys(p["vitals"] as object).length;
  return n;
}
