import type { Visit } from "../shared/schemas/api.ts";
import { ApiError } from "./http.ts";

/**
 * The server refuses to capture the patient's conversation before consent (BUG-003, C4).
 * The doctor's own dictation (findings, diagnosis, plan) records the doctor, so it stays allowed.
 */
export function assertCaptureAllowed(visit: Visit, what: "conversation" | "dictation"): void {
  if (what === "dictation") return;
  if (!visit.consent?.given)
    throw new ApiError(
      409,
      "consent_required",
      "Patient consent is not recorded yet.",
      "Ask for consent on the Consent tab first.",
    );
}
