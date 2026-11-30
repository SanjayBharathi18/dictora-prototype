import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { LlmDiagnosis, LlmFindings, LlmPlan, LlmQa, type StageName } from "../../shared/schemas/llm.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";
import type { Patient } from "../../shared/schemas/api.ts";
import { parseFindings } from "../../shared/parse/findings.ts";
import { parseDiagnosis } from "../../shared/parse/diagnosis.ts";
import { parsePlan } from "../../shared/parse/plan-router.ts";
import { rulesQa } from "../../shared/parse/qa-rules.ts";
import { splitFindingsAndDiagnosis } from "../../shared/parse/diagnose-split.ts";
import { groundList } from "../../shared/clinical/ground.ts";
import { toPatch, type StageResponse } from "../../shared/clinical/stage-patch.ts";
import { findDrugs } from "../../shared/clinical/match.ts";
import { DEMO, renderTranscript, sameText } from "../../shared/demo/script.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { LlmCall } from "./llm.ts";
import type { PromptName } from "./prompts.ts";

const SCHEMAS = { qa: LlmQa, findings: LlmFindings, diagnosis: LlmDiagnosis, plan: LlmPlan } as const;
type Raw = z.infer<(typeof SCHEMAS)[StageName]>;

export function rulesFor(stage: StageName, text: string): Raw {
  switch (stage) {
    case "qa":
      return rulesQa(text);
    case "findings":
      return parseFindings(splitFindingsAndDiagnosis(text).findings);
    case "diagnosis":
      return parseDiagnosis(splitFindingsAndDiagnosis(text).diagnosis);
    case "plan":
      return parsePlan(text);
  }
}

function scriptedFor(stage: StageName, text: string): Raw | null {
  if (stage === "qa" && sameText(text, renderTranscript(DEMO.talk))) return DEMO.qaOutput;
  return null;
}

function renderInput(stage: StageName, text: string, patient: Patient, note: ConsultationNote): string {
  const parts: string[] = [];
  if (stage === "qa") {
    parts.push(
      `<patient_language>${patient.preferredLanguage} (${languageName(patient.preferredLanguage)})</patient_language>`,
    );
    parts.push(`<existing_qa>${JSON.stringify(note.qa.map((q) => q.question))}</existing_qa>`);
    parts.push(`<transcript>\n${text}\n</transcript>`);
  } else if (stage === "plan") {
    const hits = findDrugs(text).map((h) => ({
      spoken: text.slice(h.start, h.end),
      generic: h.entry.generic,
      forms: h.entry.forms,
      usualStrengths: h.entry.strengths.map((s) => `${s} ${h.entry.defaultUnit}`),
    }));
    parts.push(`<formulary_hits>${JSON.stringify(hits)}</formulary_hits>`);
    parts.push(
      `<existing_rx>${JSON.stringify(note.plan.rx.map((r) => ({ generic: r.generic, strength: r.strength })))}</existing_rx>`,
    );
    parts.push(`<dictation>\n${text}\n</dictation>`);
  } else {
    parts.push(`<dictation>\n${text}\n</dictation>`);
  }
  return parts.join("\n");
}

export async function runStage(args: {
  stage: StageName;
  text: string;
  scripted: boolean;
  mode: "live" | "rules" | "scripted";
  patient: Patient;
  note: ConsultationNote;
  llm: LlmCall | null;
  prompts: Record<PromptName, string>;
  signal?: AbortSignal;
}): Promise<StageResponse> {
  const started = performance.now();
  const warnings: string[] = [];
  let mode: StageResponse["mode"] = args.mode;
  let raw: Raw | null = null;

  if (args.scripted || args.mode === "scripted") {
    raw = scriptedFor(args.stage, args.text);
    if (raw) mode = "scripted";
  }
  if (!raw && args.mode === "live" && args.llm) {
    try {
      raw = await args.llm({
        system: args.prompts[args.stage],
        user: renderInput(args.stage, args.text, args.patient, args.note),
        schema: SCHEMAS[args.stage],
        label: args.stage,
        signal: args.signal,
      });
      mode = "live";
    } catch {
      warnings.push("AI unavailable — used quick rules");
    }
  }
  if (!raw) {
    raw = rulesFor(args.stage, args.text);
    if (mode !== "scripted") mode = "rules";
  }

  raw = ground(args.stage, raw, args.text, warnings);
  const provenance = mode === "live" ? "ai" : mode === "scripted" ? "scripted" : "rules";
  const patch = toPatch(
    args.stage,
    raw,
    provenance,
    randomUUID,
    { allergies: args.patient.allergies },
    args.note,
  );
  return { patch, mode, warnings, latencyMs: Math.round(performance.now() - started) };
}

function ground(stage: StageName, raw: Raw, input: string, warnings: string[]): Raw {
  let dropped = 0;
  const g = <T extends { sourceText: string }>(items: T[]): T[] => {
    const r = groundList(items, input);
    dropped += r.dropped;
    return r.kept;
  };
  let out: Raw;
  switch (stage) {
    case "qa": {
      const r = raw as LlmQa;
      out = { ...r, items: g(r.items), turns: g(r.turns) };
      break;
    }
    case "findings": {
      const r = raw as LlmFindings;
      out = { ...r, exam: g(r.exam) };
      break;
    }
    case "diagnosis": {
      const r = raw as LlmDiagnosis;
      out = { ...r, items: g(r.items) };
      break;
    }
    case "plan": {
      const r = raw as LlmPlan;
      const fu = r.followUp ? (g([r.followUp])[0] ?? null) : null;
      const ref = r.referral ? (g([r.referral])[0] ?? null) : null;
      out = {
        rx: g(r.rx),
        investigations: g(r.investigations),
        nursing: g(r.nursing),
        advice: g(r.advice),
        followUp: fu,
        referral: ref,
      };
      break;
    }
  }
  if (dropped) warnings.push(`Dropped ${dropped} item(s) not found in what was said`);
  return out;
}
