import type { ConsultationNote, Flag } from "../schemas/note.ts";
import { rxDisplayName } from "./readback.ts";

export type BlockingIssue = {
  itemId: string;
  kind: Flag["kind"] | "readback_pending" | "empty_note";
  field: string | null;
  message: string;
};

export function blockingIssues(note: ConsultationNote): BlockingIssue[] {
  const issues: BlockingIssue[] = [];
  const p = note.plan;
  if (!note.diagnosis.length && !p.rx.length && !p.investigations.length && !p.advice.length) {
    // Confirming nothing would print an empty, signed prescription (BUG-008).
    issues.push({
      itemId: "note",
      kind: "empty_note",
      field: null,
      message: "Nothing to confirm yet. Add a diagnosis, a test, advice or a medicine.",
    });
  }
  for (const rx of note.plan.rx) {
    const name = rxDisplayName(rx);
    for (const f of rx.flags) {
      if (f.kind === "missing_field" || f.kind === "allergy" || f.kind === "not_in_formulary") {
        issues.push({ itemId: rx.id, kind: f.kind, field: f.field, message: `${name}: ${f.message}` });
      }
    }
    // "Skip read-back" marks the rows present at that moment as skipped. A row added later is
    // pending again and must be read back (BUG-030); `readBackSkipped` is kept for old notes only.
    if (rx.readBack === "pending") {
      issues.push({
        itemId: rx.id,
        kind: "readback_pending",
        field: null,
        message: `${name}: not read back yet`,
      });
    }
  }
  return issues;
}
