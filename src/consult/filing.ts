import { AI_TIMEOUT_MS, api, ApiErr } from "../lib/api.ts";
import { toast } from "../lib/toast.ts";
import type { DictationSource } from "../voice/dictation-box.ts";
import { applyPatch, toPatch, type StageResponse } from "../../shared/clinical/stage-patch.ts";
import { parseCommand, type CommandIntent } from "../../shared/parse/commands.ts";
import { splitFindingsAndDiagnosis } from "../../shared/parse/diagnose-split.ts";
import { parseDiagnosis } from "../../shared/parse/diagnosis.ts";
import { parseFindings } from "../../shared/parse/findings.ts";
import { parsePlan } from "../../shared/parse/plan-router.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { StageName } from "../../shared/schemas/llm.ts";
import type { DictStage } from "./dictation.ts";
import type { Dock } from "./dock.ts";
import type { Edits } from "./edits.ts";
import type { AddedLog } from "./last-added.ts";
import type { Store } from "./store.ts";
import { createStructureQueue, removeIds } from "./structure-queue.ts";
import type { Voice } from "./voice.ts";

/** The Diagnosis tab files one dictation into both findings and diagnosis. */
const STAGE_TO_LLM: Record<DictStage, StageName[]> = {
  diagnose: ["findings", "diagnosis"],
  plan: ["plan"],
  review: ["plan"],
};

/**
 * Files what the doctor dictates into the note. Each dictation goes to its stages on the server (the
 * live AI, or the rule-based parsers in Rules mode); the results land in the order the dictations were
 * given, and one toast says where they went, with Undo.
 */
export function createFiling(deps: {
  cfg: AppConfig;
  store: Store;
  dock: Dock;
  voice: Pick<Voice, "micOpen">;
  edits: Pick<Edits, "editable" | "undo" | "rememberUndo">;
  addedLog: AddedLog;
  /** A dictation that is a voice command ("Dictora next") runs it instead of filing it. */
  command: (cmd: CommandIntent) => Promise<void>;
  needConsent: () => void;
}) {
  const { cfg, store, dock, voice, edits, addedLog, command, needConsent } = deps;
  const structureQueue = createStructureQueue();
  let structuring = 0;

  async function dictate(stage: DictStage, text: string, source: DictationSource): Promise<void> {
    const cmd = parseCommand(text, "dictation");
    if (cmd) {
      await command(cmd);
      return;
    }
    const { targets, body } = dictationTargets(stage, text);
    await structureMany(targets, body, source);
  }

  function structure(
    stage: StageName,
    text: string,
    source: DictationSource | "webspeech",
  ): Promise<boolean> {
    return structureMany([stage], text, source);
  }

  /**
   * Sends one dictation to one or more stages in parallel. Results are applied in the order the
   * dictations were given, onto the note as it is then. Resolves true when filed.
   */
  async function structureMany(
    stages: StageName[],
    text: string,
    source: DictationSource | "webspeech",
  ): Promise<boolean> {
    if (!edits.editable()) return false;
    const s = store.get();
    const patient = { allergies: s.patient.allergies };
    // Live mode shows the quick rules drafts at once. Their ids are kept, so the real result (or an
    // error) takes back exactly these drafts and nothing else.
    const quickIds = new Set<string>();
    if (cfg.llmMode === "live" && !stages.includes("qa")) {
      let quick = s.note;
      for (const st of stages) {
        const patch = toPatch(st, quickRules(st, text), "rules", () => crypto.randomUUID(), patient, quick);
        // Vitals have no id to take back, so they wait for the real result.
        if (patch.stage === "findings") patch.vitals = {};
        const r = applyPatch(quick, patch, patient);
        quick = r.note;
        for (const a of r.added) quickIds.add(a.id);
      }
      store.setNote(quick, { save: false });
    }
    structuring++;
    dock.setState(
      "processing",
      stages.includes("qa") ? "Writing up the conversation…" : "Filing what you said…",
      "",
    );
    const request = Promise.all(
      stages.map((stage) =>
        api<StageResponse>(
          "POST",
          "/ai/structure",
          { visitId: s.visit.id, stage, text, source },
          { timeoutMs: AI_TIMEOUT_MS },
        ),
      ),
    );
    try {
      return await structureQueue.run(
        request,
        (results) => applyResults(results, quickIds, patient),
        (err) => {
          if (quickIds.size) store.setNote(removeIds(store.get().note, quickIds));
          if (err instanceof ApiErr && err.code === "consent_required") needConsent();
          else
            toast(
              err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not process that. Try again.",
              { tone: "danger" },
            );
        },
      );
    } finally {
      structuring--;
      if (!structuring)
        dock.setState(voice.micOpen() ? "listening" : "idle", dock.label(store.get().stage), "");
    }
  }

  function applyResults(
    results: StageResponse[],
    quickIds: Set<string>,
    patient: { allergies: string[] },
  ): void {
    if (store.get().locked) {
      toast("This consultation was confirmed, so that dictation was not filed.", { tone: "warn" });
      return;
    }
    const base = removeIds(store.get().note, quickIds);
    let note = base;
    const added: { section: string; id: string }[] = [];
    const updated: string[] = [];
    for (const res of results) {
      const r = applyPatch(note, res.patch, patient);
      note = r.note;
      added.push(...r.added);
      updated.push(...r.updated);
    }
    edits.rememberUndo(base);
    store.setNote(note);
    for (const a of added) addedLog.push(a.section, a.id);
    store.ui({ highlight: new Set([...added.map((a) => a.id), ...updated]) });
    const notice = filedNotice(results, added, updated);
    toast(notice.text, {
      tone: notice.tone,
      action: notice.undo ? { label: "Undo", run: () => edits.undo() } : undefined,
    });
  }

  return { dictate, structure };
}

/**
 * Where a dictation goes: the stages of its tab, unless it opens with a heading. "Findings:" and
 * "Diagnosis:" go to that stage without the heading; a plan heading ("Rx:", "Advice:") goes to the plan.
 */
export function dictationTargets(stage: DictStage, text: string): { targets: StageName[]; body: string } {
  let targets: StageName[] = STAGE_TO_LLM[stage];
  let body = text;
  const prefix =
    /^\s*(findings?|examination|o\/e|diagnosis|dx|rx|plan|test|tests|nurse|advice|follow[- ]?up)\s*[:-]\s*/i.exec(
      text,
    );
  if (prefix) {
    const p = prefix[1]!.toLowerCase();
    if (/^(finding|examination|o\/e)/.test(p)) {
      targets = ["findings"];
      body = text.slice(prefix[0].length);
    } else if (/^(diagnosis|dx)/.test(p)) {
      targets = ["diagnosis"];
      body = text.slice(prefix[0].length);
    } else targets = ["plan"];
  }
  return { targets, body };
}

function quickRules(stage: StageName, text: string) {
  if (stage === "plan") return parsePlan(text);
  if (stage === "findings") return parseFindings(splitFindingsAndDiagnosis(text).findings);
  return parseDiagnosis(splitFindingsAndDiagnosis(text).diagnosis);
}

/** "A", "A and B", "A, B and C". */
const andList = (items: string[]): string =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? "");

/**
 * The toast after a filing: where the items went, "(Rules mode)" when the rule-based parsers filed them
 * (docs/safety.md), and the server's warnings. Undo is offered when something new was filed.
 */
export function filedNotice(
  results: Pick<StageResponse, "mode" | "warnings">[],
  added: { section: string }[],
  updated: string[],
): { text: string; tone: "info" | "warn"; undo: boolean } {
  const sections = [...new Set(added.map((a) => sectionLabel(a.section)))];
  const warnings = [...new Set(results.flatMap((r) => r.warnings))];
  const msg =
    updated.length && !added.length
      ? "Updated the existing medicine row"
      : sections.length
        ? `Filed under ${andList(sections)}`
        : "Nothing new recognised. Check the wording.";
  const rules = results.some((r) => r.mode === "rules") ? " (Rules mode)" : "";
  return {
    text: `${msg}${rules}${warnings.length ? `. ${warnings.join(". ")}` : ""}`,
    tone: sections.length || updated.length ? "info" : "warn",
    undo: sections.length > 0,
  };
}

function sectionLabel(section: string): string {
  return (
    {
      conversation: "Conversation",
      qa: "Q&A summary",
      vitals: "Vitals",
      exam: "Examination",
      diagnosis: "Diagnosis",
      rx: "Prescription",
      investigations: "Investigations",
      nursing: "Nursing",
      advice: "Advice",
      followUp: "Follow-up",
      referral: "Referral",
    }[section] ?? section
  );
}
