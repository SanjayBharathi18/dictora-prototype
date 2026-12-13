import type { Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";

export type Stage = "consent" | "talk" | "diagnose" | "plan" | "review" | "done";
/** The four steps of the note. The step row adds Consent before them and Send ("done") after them. */
export const STAGES: { id: Stage; label: string }[] = [
  { id: "talk", label: "Q&A" },
  { id: "diagnose", label: "Diagnosis" },
  { id: "plan", label: "Plan" },
  { id: "review", label: "Prescription" },
];

/**
 * Where a visit opens: Send once it is confirmed, Consent until the patient has answered, else just past
 * the last step with something filed in it.
 */
export function firstStage(v: {
  visit: Pick<Visit, "consent">;
  note: ConsultationNote;
  locked: boolean;
}): Stage {
  const n = v.note;
  return v.locked
    ? "done"
    : !v.visit.consent
      ? "consent"
      : n.plan.rx.length || n.plan.investigations.length || n.plan.advice.length
        ? "review"
        : n.diagnosis.length || n.findings.exam.length
          ? "plan"
          : n.conversation.length || n.qa.length
            ? "diagnose"
            : "talk";
}

/**
 * Where a move to `target` lands: a confirmed note opens only Prescription and Send, Send waits for the
 * confirm, and Q&A waits for consent. `endsReadBack`: the move leaves the read-back on the Prescription step.
 */
export function stepTo(
  target: Stage,
  s: { locked: boolean; consent: Visit["consent"] },
): { stage: Stage; endsReadBack: boolean } {
  let stage = target;
  if (s.locked && stage !== "done" && stage !== "review") stage = "done";
  const endsReadBack = stage !== "review";
  if (!s.locked && stage === "done") stage = "review";
  if (stage === "talk" && !s.consent) stage = "consent";
  return { stage, endsReadBack };
}

/** The tab after (1) or before (-1) this one; null past either end, and from Consent or Send. */
export function adjacentStage(stage: Stage, step: 1 | -1): Stage | null {
  const idx = STAGES.findIndex((x) => x.id === stage);
  if (step === 1) return idx >= 0 && idx < STAGES.length - 1 ? STAGES[idx + 1]!.id : null;
  return idx > 0 ? STAGES[idx - 1]!.id : null;
}
