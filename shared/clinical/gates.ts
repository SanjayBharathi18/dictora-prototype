import type { ConsultationNote, Flag } from "../schemas/note.ts";
import { rxDisplayName } from "./readback.ts";

export type BlockingIssue = {
  itemId: string;
  kind: Flag["kind"] | "readback_pending";
  field: string | null;
  message: string;
};

export function blockingIssues(note: ConsultationNote): BlockingIssue[] {
  const issues: BlockingIssue[] = [];
  for (const rx of note.plan.rx) {
    const name = rxDisplayName(rx);
    for (const f of rx.flags) {
      if (f.kind === "missing_field" || f.kind === "allergy" || f.kind === "not_in_formulary") {
        issues.push({ itemId: rx.id, kind: f.kind, field: f.field, message: `${name}: ${f.message}` });
      }
    }
    if (rx.readBack === "pending" && !note.readBackSkipped) {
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
