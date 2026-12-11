import type { SinceLastVisit } from "../../shared/schemas/ask.ts";
import type { Deps } from "../http.ts";
import { sinceThread } from "../patient/since-thread.ts";

/**
 * STUB from the platform seams. CH-10 owns this file: it fills `doses` and `feelings` from `checkin`.
 * `questions` and `alerts` come from CH-12's `sinceThread`, so neither change edits the other's file.
 */
export function sinceLastVisit(d: Deps, patientId: string, sinceIso: string): SinceLastVisit {
  return {
    since: sinceIso,
    doses: { taken: 0, notTaken: 0, unsure: 0 },
    feelings: [],
    ...sinceThread(d, patientId, sinceIso),
  };
}
