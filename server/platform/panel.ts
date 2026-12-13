import type { LangCode } from "../../shared/schemas/api.ts";

/**
 * The input of a record panel's server side: `similarPanel` and `coverPanel`.
 * The share routes call them for `/api/record-access/:accessId/similar` and `/cover` (the doctor). Only
 * `coverPanel` reads `audience`: similar patients are for doctors only.
 */
export type PanelInput = {
  patientId: string;
  /** The hospital the question is about (the doctor's, or the one she picked); null when none. */
  hospitalId: string | null;
  /** The procedure being discussed (e.g. "knee replacement"), when there is one. */
  procedure: string | null;
  /** Who reads it: the doctor on the shared record, or the patient in her app. */
  audience: "doctor" | "patient";
  lang: LangCode;
};
