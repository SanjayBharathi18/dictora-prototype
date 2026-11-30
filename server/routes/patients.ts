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
import { body, notFound, type Deps } from "../http.ts";
import { todayIst } from "../db/repos.ts";
import { rxDisplayName } from "../../shared/clinical/readback.ts";

export function patientRoutes(d: Deps) {
  const r = new Hono();

  r.post("/patients/lookup", async (c) => {
    const q = await body(c, LookupInput);
    const matches = d.repos.patients.lookup(q).map((p) => summary(d, p.id)!);
    return c.json({ matches });
  });

  r.post("/patients", async (c) => {
    const input = await body(c, PatientInput);
    return c.json(d.repos.patients.create(input), 201);
  });

  r.get("/patients/:id/summary", (c) => {
    const s = summary(d, c.req.param("id"));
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
    const { text } = await body(c, QuickAddInput);
    const rules = parseQuickAdd(text);
    let fields = rules;
    let mode: "rules" | "live" = "rules";
    if (d.cfg.llmMode === "live" && d.llm && !rules.name) {
      try {
        fields = await d.llm({
          system: d.prompts["quick-add"],
          user: `<utterance>${text}</utterance>`,
          schema: LlmQuickAdd,
          label: "quick_add",
        });
        mode = "live";
      } catch {
        fields = rules;
      }
    }
    return c.json({ fields, mode });
  });

  return r;
}

export function summary(d: Deps, patientId: string): PatientSummary | null {
  const patient = d.repos.patients.get(patientId);
  if (!patient) return null;
  const last = d.repos.visits.lastConfirmed(patientId, todayIst());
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
              x.durationValue != null ? `${x.durationValue} ${x.durationUnit}` : null,
            ]
              .filter(Boolean)
              .join(" "),
          ),
          rxItems: last.note.plan.rx,
        }
      : null,
  };
}
