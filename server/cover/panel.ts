import type { Deps } from "../http.ts";
import { NOT_BUILT, type PanelInput } from "../platform/panel.ts";

/**
 * "Is it covered here" (P3): whether PM-JAY may cover the procedure at this hospital, indicative and
 * sourced, handed to the Arogya Mitra desk (C21). Owned by CH-13; returns `{ status: "not_built" }` until
 * then (CH-09 scaffold).
 */
export async function coverPanel(d: Deps, input: PanelInput): Promise<unknown> {
  return NOT_BUILT;
}
