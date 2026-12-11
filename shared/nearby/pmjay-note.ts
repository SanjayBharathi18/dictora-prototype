import { findProcedures, plannedProcedures, type ProcedureId } from "../record/procedures.ts";
import type { ConsultationNote } from "../schemas/note.ts";

/**
 * The PM-JAY note on P1 (CH-14.R6.1). PM-JAY covers up to 3 days before and 15 days after hospitalisation,
 * medicines included [P] (specs/product/p3-pmjay-karnataka.md §5), so medicines bought in the first 15 days after
 * a surgery may already be paid for. The note is shown when the prescription's visit names a procedure and is less
 * than 15 days old; it never says she is covered, only where to ask.
 */

export const PMJAY_DAYS_AFTER = 15;
export const PMJAY_SOURCE_URL = "https://www.pib.gov.in/PressNoteDetails.aspx?NoteId=153181&ModuleId=3";

/** Whole calendar days from one `YYYY-MM-DD` date to another; null when either is not a date. */
export function daysBetween(from: string, to: string): number | null {
  const day = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : null;
  };
  const a = day(from);
  const b = day(to);
  return a === null || b === null ? null : b - a;
}

/**
 * The procedure behind the note: the first one the visit's note names (its diagnosis, advice, referral or findings
 * notes, or the chief complaint), when the visit was 0 to 14 days before `today`. Else null.
 */
export function pmjayProcedure(note: ConsultationNote, visitDate: string, today: string): ProcedureId | null {
  const age = daysBetween(visitDate, today);
  if (age === null || age < 0 || age >= PMJAY_DAYS_AFTER) return null;
  return plannedProcedures(note)[0]?.id ?? findProcedures(note.chiefComplaint ?? "")[0] ?? null;
}
