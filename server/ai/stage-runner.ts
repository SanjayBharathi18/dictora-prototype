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
import { checkRxValues, checkVitals, groundList } from "../../shared/clinical/verify.ts";
import { toPatch, type StageResponse } from "../../shared/clinical/stage-patch.ts";
import { findDrugs } from "../../shared/clinical/match.ts";
import { DEMO, renderTranscript, sameText } from "../../shared/demo/script.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import { log } from "../log.ts";
import type { LlmCall } from "./llm.ts";
import { promptText } from "./prompt-input.ts";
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

/**
 * The model's input. User and note text goes through promptText(), so it can't close or open a
 * tag (BUG-088). Scripted matching and grounding use the raw text.
 */
function renderInput(stage: StageName, raw: string, patient: Patient, note: ConsultationNote): string {
  const text = promptText(raw);
  const json = (v: unknown) => promptText(JSON.stringify(v));
  const parts: string[] = [];
  if (stage === "qa") {
    parts.push(
      `<patient_language>${patient.preferredLanguage} (${languageName(patient.preferredLanguage)})</patient_language>`,
    );
    parts.push(`<existing_qa>${json(note.qa.map((q) => q.question))}</existing_qa>`);
    parts.push(`<transcript>\n${text}\n</transcript>`);
  } else if (stage === "plan") {
    const hits = findDrugs(raw).map((h) => ({
      spoken: raw.slice(h.start, h.end),
      generic: h.entry.generic,
      forms: h.entry.forms,
      usualStrengths: h.entry.strengths.map((s) => `${s} ${h.entry.defaultUnit}`),
    }));
    parts.push(`<formulary_hits>${json(hits)}</formulary_hits>`);
    parts.push(
      `<existing_rx>${json(note.plan.rx.map((r) => ({ generic: r.generic, strength: r.strength })))}</existing_rx>`,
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
  // "scripted" only when a demo fixture answered and "live" only when the model did. Anything else
  // came from the rules parser and says so, whatever LLM_MODE is (BUG-080).
  let mode: StageResponse["mode"] = "rules";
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
  if (!raw) raw = rulesFor(args.stage, args.text);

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

/**
 * Drops items whose quote was not said (BUG-066) and nulls Rx numbers and vitals that were not
 * said (BUG-067). Each change becomes a warning for the doctor; nothing is filled in instead.
 */
export function ground(stage: StageName, raw: Raw, input: string, warnings: string[]): Raw {
  const dropped: { sourceText: string }[] = [];
  const nulled: string[] = [];
  const g = <T extends { sourceText: string }>(items: T[]): T[] => {
    const r = groundList(items, input);
    dropped.push(...r.dropped);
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
      const v = checkVitals(r.vitals, input);
      nulled.push(...v.nulled);
      warnings.push(...v.warnings);
      out = { ...r, vitals: v.vitals, exam: g(r.exam) };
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
      const rx = g(r.rx).map((row) => {
        const c = checkRxValues(row, input);
        nulled.push(...c.nulled);
        warnings.push(...c.warnings);
        return c.row;
      });
      out = {
        rx,
        investigations: g(r.investigations),
        nursing: g(r.nursing),
        advice: g(r.advice),
        followUp: fu,
        referral: ref,
      };
      break;
    }
  }
  if (dropped.length) warnings.push(`Dropped ${dropped.length} item(s) not found in what was said`);
  if (dropped.length || nulled.length) {
    // No patient text in logs: counts, quote lengths and field names only.
    log("warn", "grounding_changed", {
      stage,
      dropped: dropped.length,
      droppedChars: dropped.map((d) => d.sourceText.length),
      nulled,
    });
  }
  return out;
}
