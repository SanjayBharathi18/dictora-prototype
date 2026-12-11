import type { Deps } from "../http.ts";
import type { PanelInput } from "../platform/panel.ts";
import { createCover } from "./pmjay.ts";
import type { CoverResult } from "../../shared/schemas/cover.ts";

/**
 * "Is it covered here" (P3) on her shared record: whether PM-JAY may cover the procedure at this hospital,
 * indicative and sourced, handed to the Arogya Mitra desk (C21). Owned by CH-13 (R6.2).
 *
 * CH-10 calls it for `GET /api/record-access/:accessId/cover?procedure=` after its share check, with the
 * viewing doctor's hospital (null for a guest). A doctor reads it in English, the language of the doctor's
 * screens, and never sees what she hid (C18). Returns `CoverResult` (`shared/schemas/cover.ts`).
 */
export async function coverPanel(d: Deps, input: PanelInput): Promise<CoverResult> {
  const doctor = input.audience === "doctor";
  return createCover(d).answer({
    patientId: input.patientId,
    hospitalId: input.hospitalId,
    asked: input.procedure?.trim() ? input.procedure.trim().slice(0, 200) : null,
    audience: input.audience,
    lang: doctor ? "en-IN" : input.lang,
    readerAccountId: null,
  });
}
