import { ApiError, type Deps } from "../http.ts";
import type { PanelInput } from "../platform/panel.ts";
import { findProcedures, procedureById, type ProcedureId } from "../../shared/record/procedures.ts";
import type { SimilarResult } from "../../shared/schemas/similar.ts";
import { createSimilar } from "./similar.ts";

/**
 * "Patients like this one" (P5): de-identified, consented outcomes of similar patients (C20). Owned by
 * CH-15. CH-10 calls it for `GET /api/record-access/:accessId/similar?procedure=` with the doctor's
 * hospital; the reply is `SimilarResult` (shared/schemas/similar.ts), the same shape her app gets.
 *
 * `procedure` may be an id ("tkr") or words ("knee replacement"); empty = the one planned in her notes.
 * Words that name no known procedure are a 400. A doctor gets cases only after her yes (C4), never from
 * what she hid, and only at their own hospital (null = a guest: `no_hospital`).
 */
export async function similarPanel(d: Deps, input: PanelInput): Promise<SimilarResult> {
  return createSimilar(d).result({
    patientId: input.patientId,
    audience: input.audience,
    lang: input.lang,
    hospitalId: input.hospitalId,
    procedure: procedureOf(input.procedure),
    actor: input.audience === "doctor" ? "doctor" : "patient",
  });
}

function procedureOf(text: string | null): ProcedureId | null {
  const t = text?.trim();
  if (!t) return null;
  const id = procedureById(t.toLowerCase())?.id ?? findProcedures(t)[0];
  if (!id)
    throw new ApiError(
      400,
      "invalid_query",
      "That procedure is not known yet.",
      "Pick a procedure from the list.",
    );
  return id;
}
