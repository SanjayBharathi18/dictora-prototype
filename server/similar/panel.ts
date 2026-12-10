import type { Deps } from "../http.ts";
import { NOT_BUILT, type PanelInput } from "../platform/panel.ts";

/**
 * "Patients like this one" (P5): de-identified, consented outcomes of similar patients (C20). Owned by
 * CH-15; returns `{ status: "not_built" }` until then (CH-09 scaffold).
 */
export async function similarPanel(d: Deps, input: PanelInput): Promise<unknown> {
  return NOT_BUILT;
}
