import type { z } from "zod";
import { ApiError, type Deps } from "../http.ts";
import { platformPrompt } from "../ai/platform-prompts.ts";
import { LlmCard, LlmCoverWords, type ReadCardResult } from "../../shared/schemas/cover.ts";
import { maskLast4 } from "../../shared/cover/parse-cover.ts";
import type { CoverScheme } from "../../shared/schemas/cover.ts";
import type { LangCode } from "../../shared/schemas/api.ts";

/**
 * The two LLM steps of P3 (CH-13.R2.1, R2.3). Both are optional: with no key the app offers the demo card, a
 * tap and the rules.
 *
 *   read_card    a photo of her card → scheme, name, number. The number is cut to its last 4 characters here,
 *                at once; the photo and the full number are never stored, logged or sent back.
 *   parse_cover  what she said, when the rules found nothing.
 *
 * The LLM layer logs the label, the outcome and the time only, never the photo, the words or the reply.
 */

export async function readCard(
  d: Deps,
  image: { mime: string; base64: string },
  signal: AbortSignal,
): Promise<ReadCardResult> {
  if (!d.llm)
    throw new ApiError(
      503,
      "llm_unavailable",
      "Reading a card photo needs the AI, which is not set up here.",
      "Say which card it is, or tap it.",
    );
  let read: z.infer<typeof LlmCard>;
  try {
    read = await d.llm({
      system: platformPrompt("read-card"),
      user: "Read the health card in the attached photo and return the JSON object.",
      schema: LlmCard,
      label: "read_card",
      signal,
      images: [image],
    });
  } catch {
    throw new ApiError(
      502,
      "read_failed",
      "Couldn't read the card.",
      "Take the photo again, flat and in good light, or say which card it is.",
    );
  }
  const last4 = maskLast4(read.cardNumber);
  return {
    scheme: read.scheme === "unclear" ? null : read.scheme,
    nameOnCard: read.nameOnCard?.trim() || null,
    last4,
    mode: "live",
  };
}

/** Her words → a card, by the LLM. Null when there is no key, the call fails, or it can't tell. */
export async function parseCoverLlm(
  d: Deps,
  text: string,
  lang: LangCode,
  signal: AbortSignal,
): Promise<{ scheme: CoverScheme | null; last4: string | null } | null> {
  if (!d.llm) return null;
  try {
    const out = await d.llm({
      system: platformPrompt("parse-cover"),
      user: JSON.stringify({ language: lang, words: text }),
      schema: LlmCoverWords,
      label: "parse_cover",
      signal,
    });
    return {
      scheme: out.scheme === "unclear" ? null : out.scheme,
      last4: maskLast4(out.last4),
    };
  } catch {
    return null;
  }
}
