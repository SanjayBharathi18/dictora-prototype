import type { api } from "../lib/api.ts";
import type { LangCode } from "../../shared/schemas/api.ts";

/**
 * What a panel on the doctor's view of a shared record gets (CH-09 scaffold). CH-10 builds the page and
 * serves the panels' data under `/api/record-access/:accessId/similar` and `/cover`; CH-15 fills
 * `panel-similar.ts` and CH-13 fills `panel-cover.ts`.
 */
export type PanelCtx = {
  api: typeof api;
  /** The doctor's access to this record (CH-10's share approval). */
  accessId: string;
  patientId: string;
  /** The procedure being discussed (e.g. a knee replacement), when there is one. */
  procedure: string | null;
  lang: LangCode;
};
