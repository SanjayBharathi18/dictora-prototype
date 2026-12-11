import { Hono } from "hono";
import {
  LookupInput,
  PatientInput,
  PatientPatch,
  QuickAddInput,
  type PatientSummary,
} from "../../shared/schemas/api.ts";
import { LlmQuickAdd } from "../../shared/schemas/llm.ts";
import { parseQuickAdd } from "../../shared/parse/quick-add.ts";
import { body, deadline, notFound, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { istDay } from "../../shared/time/days.ts";
import { amountText, rxDisplayName } from "../../shared/clinical/readback.ts";
import { groundQuickAdd, quickAddPrompt } from "../ai/quick-add.ts";
import { log } from "../log.ts";
import { scopeHospitalId } from "../auth/guard.ts";

export function patientRoutes(d: Deps, limits: Limits) {
  const r = new Hono();

  r.post("/patients/lookup", async (c) => {
    const q = await body(c, LookupInput);
    const hospitalId = scopeHospitalId(c, d);
    const matches = d.repos.patients.lookup(q).map((p) => summary(d, p.id, hospitalId)!);
    return c.json({ matches });
  });

  r.post("/patients", async (c) => {
    const input = await body(c, PatientInput);
    return c.json(d.repos.patients.create(input), 201);
  });

  r.get("/patients/:id/summary", (c) => {
    const s = summary(d, c.req.param("id"), scopeHospitalId(c, d));
    if (!s) throw notFound("Patient");
    return c.json(s);
  });

  r.patch("/patients/:id", async (c) => {
    const patch = await body(c, PatientPatch);
    const p = d.repos.patients.update(c.req.param("id"), patch);
    if (!p) throw notFound("Patient");
    return c.json(p);
  });

  r.post("/ai/quick-add", async (c) => {
    limits.ai(c);
    const { text } = await body(c, QuickAddInput);
    const rules = parseQuickAdd(text);
    if (d.cfg.llmMode !== "live" || !d.llm || rules.name) return c.json({ fields: rules, mode: "rules" });
    try {
      const ai = await d.llm({
        system: d.prompts["quick-add"],
        user: quickAddPrompt(text),
        schema: LlmQuickAdd,
        label: "quick_add",
        signal: deadline(c, d.cfg.LLM_TIMEOUT_MS + 2000),
      });
      // The rules' fields stay; the LLM only fills empty ones with what was said (BUG-081 f).
      const g = groundQuickAdd(text, rules, ai);
      if (g.dropped.length) log("warn", "quick_add_ungrounded", { fields: g.dropped }); // names only
      return c.json({ fields: g.fields, mode: g.used.length ? "live" : "rules" });
    } catch {
      return c.json({ fields: rules, mode: "rules" });
    }
  });

  return r;
}

/**
 * A patient and her last confirmed visit. With `hospitalId`, the last visit at that hospital only:
 * a hospital sees its own notes, and others' only through her share (CH-09, C18).
 */
export function summary(d: Deps, patientId: string, hospitalId?: string): PatientSummary | null {
  const patient = d.repos.patients.get(patientId);
  if (!patient) return null;
  const last = d.repos.visits.lastConfirmed(patientId, istDay(), hospitalId);
  return {
    patient,
    lastVisit: last
      ? {
          date: last.visit.visitDate,
          diagnosis: last.note.diagnosis.map((x) => x.text),
          rx: last.note.plan.rx.map((x) =>
            [
              rxDisplayName(x),
              x.strength,
              x.pattern,
              x.durationValue != null ? amountText(x.durationValue, x.durationUnit) : null,
            ]
              .filter(Boolean)
              .join(" "),
          ),
          rxItems: last.note.plan.rx,
        }
      : null,
  };
}
