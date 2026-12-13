import type { api } from "../lib/api.ts";
import type { LangCode } from "../../shared/schemas/api.ts";

/**
 * What a panel on the doctor's view of a shared record gets. The share builds the page and
 * serves the panels' data under `/api/record-access/:accessId/similar` and `/cover`; `panel-similar.ts`
 * and `panel-cover.ts` fill the panels.
 */
export type PanelCtx = {
  api: typeof api;
  /** The doctor's access to this record (her share approval). */
  accessId: string;
  patientId: string;
  /** The procedure being discussed (e.g. a knee replacement), when there is one. */
  procedure: string | null;
  lang: LangCode;
};
