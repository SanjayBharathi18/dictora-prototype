import type { LangCode } from "../../shared/schemas/api.ts";

/**
 * The input of a record panel's server side (CH-09 scaffold): `similarPanel` (CH-15) and `coverPanel`
 * (CH-13). CH-10 calls them for `/api/record-access/:accessId/similar` and `/cover` (the doctor), and the
 * patient app may call them for her own record (the patient).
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

/** What a panel returns before its change is built. */
export const NOT_BUILT = { status: "not_built" } as const;
