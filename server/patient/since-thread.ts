import type { SinceLastVisit } from "../../shared/schemas/ask.ts";
import type { Deps } from "../http.ts";

/**
 * STUB from the platform seams. CH-12 owns this file: the questions she asked and the alerts raised since
 * `sinceIso`, in English, for doctor B's "since last visit" (P4.3).
 */
export function sinceThread(
  _d: Deps,
  _patientId: string,
  _sinceIso: string,
): Pick<SinceLastVisit, "questions" | "alerts"> {
  return { questions: [], alerts: [] };
}
