import type { LangCode } from "../../shared/schemas/api.ts";
import type { RecordView } from "../../shared/record/view.ts";
import { findProcedures, plannedProcedures, procedureById } from "../../shared/record/procedures.ts";
import type { PanelInput } from "../platform/panel.ts";
import type { ShareRow } from "./share.ts";

/**
 * The procedure a panel is about (R7.1): `asked` (a `PROCEDURES` id, or a name `findProcedures` knows, given
 * as its id; any other text as typed, for the panel to say it doesn't know it), else the one the newest
 * visible visit plans (`plannedProcedures`, never inferred from a diagnosis: C1), else null.
 */
export function procedureOf(asked: string | undefined, record: RecordView): string | null {
  const text = asked?.trim();
  if (text) return procedureById(text.toLowerCase())?.id ?? findProcedures(text)[0] ?? text;
  const v = record.visits[0];
  return (v && plannedProcedures(v.note)[0]?.id) || null;
}

/** The input of `similarPanel` and `coverPanel` for the doctor on a share: their hospital, or null for a guest. */
export function panelInput(
  share: Pick<ShareRow, "patient_id" | "claimer_kind" | "claimer_hospital_id">,
  record: RecordView,
  asked: string | undefined,
  lang: LangCode = "en-IN",
): PanelInput {
  return {
    patientId: share.patient_id,
    hospitalId: share.claimer_kind === "doctor" ? share.claimer_hospital_id : null,
    procedure: procedureOf(asked, record),
    audience: "doctor",
    lang,
  };
}
