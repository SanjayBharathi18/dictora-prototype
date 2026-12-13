import type { LlmDiagnosis, LlmFindings, LlmPlan, LlmQa, StageName } from "../schemas/llm.ts";
import type {
  AdviceItem,
  ConsultationNote,
  DiagnosisItem,
  ExamFinding,
  Investigation,
  NursingOrder,
  Provenance,
  QaItem,
  ConversationTurn,
  RxItem,
  Vitals,
} from "../schemas/note.ts";
import { computeRxFlags, normalizeRx, type PatientContext } from "./enrich.ts";

export type StagePatch =
  | {
      stage: "qa";
      chiefComplaint: string | null;
      conversation: ConversationTurn[];
      qa: QaItem[];
      mentioned: LlmQa["mentioned"];
    }
  | {
      stage: "findings";
      vitals: Partial<Vitals>;
      /** Who filled the vitals, so rules or demo vitals are never tagged "AI draft". */
      vitalsProvenance: Provenance;
      exam: ExamFinding[];
      notes: string | null;
    }
  | { stage: "diagnosis"; diagnosis: DiagnosisItem[] }
  | {
      stage: "plan";
      rx: RxItem[];
      investigations: Investigation[];
      nursing: NursingOrder[];
      advice: AdviceItem[];
      followUp: ConsultationNote["plan"]["followUp"];
      referral: ConsultationNote["plan"]["referral"];
    };

export type StageResponse = {
  patch: StagePatch;
  /** `live` only when the model answered; anything else came from the rules parser. */
  mode: "live" | "rules";
  warnings: string[];
  latencyMs: number;
};

export type IdFn = () => string;

const WHOLE_VITALS = new Set<string>(["bpSystolic", "bpDiastolic", "pulse", "spo2", "respRate"]);

/**
 * The note stores BP, pulse, SpO2 and respiratory rate as whole numbers, but an LLM can return
 * `spo2: 97.5`. One decimal there made every later autosave fail, so round here.
 * Temperature keeps one decimal.
 */
function cleanVitals(raw: LlmFindings["vitals"]): Partial<Vitals> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v == null) continue;
    if (typeof v !== "number") out[k] = v;
    else if (!Number.isFinite(v)) continue;
    else if (WHOLE_VITALS.has(k)) out[k] = Math.round(v);
    else if (k === "tempValue") out[k] = Math.round(v * 10) / 10;
    else out[k] = v;
  }
  return out as Partial<Vitals>;
}

export function toPatch(
  stage: StageName,
  raw: LlmQa | LlmFindings | LlmDiagnosis | LlmPlan,
  provenance: Provenance,
  newId: IdFn,
  patient: PatientContext,
  existing: ConsultationNote,
): StagePatch {
  const base = (sourceText: string) => ({
    id: newId(),
    sourceText: sourceText || "(dictation)",
    provenance,
    flags: [],
  });
  switch (stage) {
    case "qa": {
      const r = raw as LlmQa;
      return {
        stage,
        chiefComplaint: r.chiefComplaint,
        conversation: r.turns.map((t) => ({
          ...base(t.sourceText),
          speaker: t.speaker,
          // A companion's relation ("Father") reaches the note; nobody else has one.
          label: t.speaker === "companion" ? t.label?.trim() || null : null,
          english: t.english,
          original: t.original,
          originalLang: t.originalLang,
        })),
        qa: r.items.map((i) => ({
          ...base(i.sourceText),
          question: i.question,
          answer: i.answer,
          originalText: i.originalText,
          originalLang: i.originalLang,
          speakerInferred: i.speakerInferred,
          flags: [
            // Rules mode translates nothing: flag only answers the speech service gave no English for.
            ...(provenance === "rules" && i.answer === i.originalText && !i.originalLang.startsWith("en")
              ? [
                  {
                    kind: "untranslated" as const,
                    field: null,
                    severity: "amber" as const,
                    message: "Not translated (Rules mode)",
                    options: [],
                  },
                ]
              : []),
            ...i.lowConfidenceTerms.map((t) => ({
              kind: "low_confidence" as const,
              field: null,
              severity: "amber" as const,
              message: `Check: "${t}"`,
              options: [],
            })),
          ],
        })),
        mentioned: r.mentioned,
      };
    }
    case "findings": {
      const r = raw as LlmFindings;
      return {
        stage,
        vitals: cleanVitals(r.vitals),
        vitalsProvenance: provenance,
        exam: r.exam.map((e) => ({ ...base(e.sourceText), system: e.system, finding: e.finding })),
        notes: r.notes,
      };
    }
    case "diagnosis": {
      const r = raw as LlmDiagnosis;
      return {
        stage,
        diagnosis: r.items.map((d) => ({ ...base(d.sourceText), text: d.text, kind: d.kind })),
      };
    }
    case "plan": {
      const r = raw as LlmPlan;
      const rx: RxItem[] = r.rx.map((x) => ({
        ...base(x.sourceText),
        ...normalizeRx(x),
        readBack: "pending" as const,
        overrides: [],
      }));
      const all = [...existing.plan.rx, ...rx];
      const ctx = { ...patient, mentionedAllergies: existing.mentioned.allergies };
      for (const item of rx) item.flags = computeRxFlags(item, ctx, all);
      return {
        stage,
        rx,
        investigations: r.investigations.map((i) => ({
          ...base(i.sourceText),
          name: i.name,
          category: i.category,
          specifics: i.specifics,
          urgency: i.urgency,
        })),
        nursing: r.nursing.map((n) => ({
          ...base(n.sourceText),
          type: n.type,
          details: n.details,
          drug: n.drug,
          dose: n.dose,
          route: n.route,
          when: n.when,
        })),
        advice: r.advice.map((a) => ({ ...base(a.sourceText), text: a.text })),
        followUp: r.followUp
          ? {
              ...base(r.followUp.sourceText),
              afterValue: r.followUp.afterValue,
              afterUnit: r.followUp.afterUnit,
              condition: r.followUp.condition,
            }
          : null,
        referral: r.referral
          ? { ...base(r.referral.sourceText), to: r.referral.to, reason: r.referral.reason }
          : null,
      };
    }
  }
}

export type ApplyResult = {
  note: ConsultationNote;
  added: { section: string; id: string; label: string }[];
  updated: string[];
};

const RX_FIELDS = [
  "form",
  "strength",
  "dose",
  "frequency",
  "pattern",
  "timing",
  "route",
  "durationValue",
  "durationUnit",
  "instructions",
] as const;

export function applyPatch(note: ConsultationNote, patch: StagePatch, patient: PatientContext): ApplyResult {
  const n: ConsultationNote = structuredClone(note);
  const added: ApplyResult["added"] = [];
  const updated: string[] = [];
  switch (patch.stage) {
    case "qa":
      n.conversation.push(...patch.conversation);
      patch.conversation.forEach((t) => added.push({ section: "conversation", id: t.id, label: t.english }));
      n.qa.push(...patch.qa);
      patch.qa.forEach((q) => added.push({ section: "qa", id: q.id, label: q.question }));
      if (patch.chiefComplaint && !n.chiefComplaint) n.chiefComplaint = patch.chiefComplaint;
      for (const k of ["allergies", "currentMeds", "chronic"] as const) {
        n.mentioned[k] = [...new Set([...n.mentioned[k], ...patch.mentioned[k]])];
      }
      break;
    case "findings":
      n.findings.vitals = { ...n.findings.vitals, ...patch.vitals };
      if (Object.keys(patch.vitals).length) {
        n.findings.vitalsProvenance = patch.vitalsProvenance;
        added.push({ section: "vitals", id: "vitals", label: "Vitals" });
      }
      n.findings.exam.push(...patch.exam);
      patch.exam.forEach((e) => added.push({ section: "exam", id: e.id, label: e.finding }));
      if (patch.notes) n.findings.notes = [n.findings.notes, patch.notes].filter(Boolean).join("; ");
      break;
    case "diagnosis":
      n.diagnosis.push(...patch.diagnosis);
      patch.diagnosis.forEach((d) => added.push({ section: "diagnosis", id: d.id, label: d.text }));
      break;
    case "plan": {
      for (const rx of patch.rx) {
        const existing = rx.formularyId ? n.plan.rx.find((o) => o.formularyId === rx.formularyId) : undefined;
        if (existing) {
          for (const f of RX_FIELDS) {
            const v = rx[f];
            if (v != null) (existing as Record<string, unknown>)[f] = v;
          }
          existing.sourceText = `${existing.sourceText} · ${rx.sourceText}`;
          existing.provenance = rx.provenance;
          existing.readBack = "pending";
          updated.push(existing.id);
        } else {
          n.plan.rx.push(rx);
          added.push({ section: "rx", id: rx.id, label: rx.generic ?? rx.drugSpoken });
        }
      }
      n.plan.investigations.push(...patch.investigations);
      patch.investigations.forEach((i) => added.push({ section: "investigations", id: i.id, label: i.name }));
      n.plan.nursing.push(...patch.nursing);
      patch.nursing.forEach((i) => added.push({ section: "nursing", id: i.id, label: i.details }));
      n.plan.advice.push(...patch.advice);
      patch.advice.forEach((i) => added.push({ section: "advice", id: i.id, label: i.text }));
      if (patch.followUp) {
        n.plan.followUp = patch.followUp;
        added.push({ section: "followUp", id: patch.followUp.id, label: "Follow-up" });
      }
      if (patch.referral) {
        n.plan.referral = patch.referral;
        added.push({ section: "referral", id: patch.referral.id, label: patch.referral.to });
      }
      break;
    }
  }
  return { note: refreshFlags(n, patient), added, updated };
}

export function refreshFlags(note: ConsultationNote, patient: PatientContext): ConsultationNote {
  const ctx = { ...patient, mentionedAllergies: note.mentioned.allergies };
  for (const rx of note.plan.rx) rx.flags = computeRxFlags(rx, ctx, note.plan.rx);
  return note;
}
