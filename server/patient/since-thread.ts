import type { SinceLastVisit } from "../../shared/schemas/ask.ts";
import type { Deps } from "../http.ts";
import { createThread } from "./thread.ts";
import type { ThreadMessage } from "../../shared/schemas/patient.ts";

/**
 * Her thread for doctor B's "since last visit" (P4.3, CH-12 owns this file): the questions she asked and the
 * emergencies raised since `sinceIso`, in English where there is one (else her words, marked "not
 * translated"), and her daily feelings. CH-10's `sinceLastVisit` merges `sinceFeelings` into `feelings`.
 */

const NOT_TRANSLATED = " (not translated)";
const english = (m: ThreadMessage) => m.english?.trim() || `${m.text}${NOT_TRANSLATED}`;

export function sinceThread(
  d: Deps,
  patientId: string,
  sinceIso: string,
): Pick<SinceLastVisit, "questions" | "alerts"> {
  const thread = createThread(d.db);
  const questions = thread
    .since(patientId, ["question"], sinceIso)
    .filter((m) => !m.demo)
    .map((m) => ({ at: m.at, text: english(m), status: m.status ?? "open" }));
  // One alert row per doctor: one line per emergency.
  const seen = new Set<string>();
  const alerts = thread
    .since(patientId, ["alert"], sinceIso)
    .filter((m) => !m.demo && !seen.has(m.parentId ?? m.id) && seen.add(m.parentId ?? m.id))
    .map((m) => ({ at: m.at, kind: m.emergency ?? "emergency", text: english(m) }));
  return { questions, alerts };
}

/** Her answers to "How is your knee today?" since `sinceIso`: better, same or worse. */
export function sinceFeelings(d: Deps, patientId: string, sinceIso: string): { at: string; text: string }[] {
  return createThread(d.db)
    .since(patientId, ["feeling"], sinceIso)
    .filter((m) => !m.demo)
    .map((m) => ({ at: m.at, text: m.text }));
}
