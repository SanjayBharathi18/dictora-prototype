import type { LangCode } from "../../shared/schemas/api.ts";
import type { AskAudience, AskResult } from "../../shared/schemas/ask.ts";
import type { Deps } from "../http.ts";

export type AskInput = {
  patientId: string;
  question: string;
  audience: AskAudience;
  lang: LangCode;
  signal?: AbortSignal;
};

/**
 * STUB from the platform seams. CH-10 owns this file and replaces the body with the ask engine
 * (retrieve → LLM → verify; rules mode with zero keys). Keep the signature: CH-12 calls it.
 */
export async function askRecord(_d: Deps, _input: AskInput): Promise<AskResult> {
  return { answer: "", citations: [], mode: "rules", unanswerable: true, passages: [] };
}
