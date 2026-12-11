import type { Deps } from "../http.ts";
import { log } from "../log.ts";
import { platformPrompt } from "../ai/platform-prompts.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import type { AdviceItem, FollowUp, RxItem } from "../../shared/schemas/note.ts";
import { LlmTranslation, type ReplyMode } from "../../shared/schemas/patient.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import { checkTranslation } from "../../shared/patient/faithful-text.ts";

/**
 * Saying a trusted English text in her language (CH-12, decision 3): the speech service first, then the LLM
 * (`answer.md`), each result kept only if it passes `checkTranslation` (numbers, medicine names, and
 * `checkFaithful` on the rows the text names). Nothing passes, or no service: the English, and a mode that says
 * why. Never logs the text.
 *
 *   live        translated and checked
 *   same        her language is English
 *   none        no service could translate (zero keys, or every call failed)
 *   unfaithful  a translation came back but failed the check
 */

export type Translated = { text: string; mode: ReplyMode; via: "speech" | "llm" | null };

export type TranslateInput = {
  english: string;
  to: LangCode;
  rx?: readonly RxItem[];
  advice?: readonly AdviceItem[];
  followUp?: FollowUp | null;
  signal?: AbortSignal;
  /** Which step of P2 asks (for the log line). */
  label: string;
};

export async function translateChecked(d: Deps, input: TranslateInput): Promise<Translated> {
  const english = input.english.trim();
  if (input.to === "en-IN" || !english) return { text: english, mode: "same", via: null };
  let failedCheck = false;
  const check = (translated: string) =>
    checkTranslation({
      english,
      translated,
      lang: input.to,
      rx: input.rx,
      advice: input.advice,
      followUp: input.followUp,
    });

  if (d.speech) {
    try {
      const out = (await d.speech.translate(english, "en-IN", input.to, input.signal)).trim();
      const c = check(out);
      if (c.ok) return { text: out, mode: "live", via: "speech" };
      failedCheck = true;
      log("warn", "p2_translation_rejected", {
        label: input.label,
        via: "speech",
        problems: c.problems.length,
      });
    } catch (err) {
      log("warn", "p2_translation_failed", { label: input.label, via: "speech", error: errorName(err) });
    }
  }
  if (d.llm) {
    try {
      const out = await d.llm({
        system: platformPrompt("answer"),
        user: JSON.stringify({ language: languageName(input.to), languageCode: input.to, text: english }),
        schema: LlmTranslation,
        label: `p2_${input.label}`,
        signal: input.signal,
      });
      const text = out.text.trim();
      const c = check(text);
      if (c.ok) return { text, mode: "live", via: "llm" };
      failedCheck = true;
      log("warn", "p2_translation_rejected", { label: input.label, via: "llm", problems: c.problems.length });
    } catch (err) {
      log("warn", "p2_translation_failed", { label: input.label, via: "llm", error: errorName(err) });
    }
  }
  return { text: english, mode: failedCheck ? "unfaithful" : "none", via: null };
}

/**
 * Her words in English, for her doctor and the rules (the speech service, then the LLM's reading in
 * `intent.md` does this too). Null when nothing could translate. Never throws.
 */
export async function toEnglish(
  d: Deps,
  text: string,
  from: LangCode,
  signal?: AbortSignal,
): Promise<string | null> {
  if (!d.speech || from === "en-IN") return null;
  try {
    const out = (await d.speech.translate(text, from, "en-IN", signal)).trim();
    return out || null;
  } catch (err) {
    log("warn", "p2_translation_failed", { label: "question", via: "speech", error: errorName(err) });
    return null;
  }
}

/** A text in her language said back in English, for the doctor's preview. Null when nothing could. */
export async function backTranslate(
  d: Deps,
  text: string,
  from: LangCode,
  signal?: AbortSignal,
): Promise<string | null> {
  if (from === "en-IN") return text;
  if (d.speech) {
    try {
      const out = (await d.speech.translate(text, from, "en-IN", signal)).trim();
      if (out) return out;
    } catch (err) {
      log("warn", "p2_translation_failed", { label: "back", via: "speech", error: errorName(err) });
    }
  }
  if (d.llm) {
    try {
      const out = await d.llm({
        system: platformPrompt("answer"),
        user: JSON.stringify({ language: "English", languageCode: "en-IN", text }),
        schema: LlmTranslation,
        label: "p2_back_translation",
        signal,
      });
      return out.text.trim() || null;
    } catch (err) {
      log("warn", "p2_translation_failed", { label: "back", via: "llm", error: errorName(err) });
    }
  }
  return null;
}

function errorName(err: unknown): string {
  return err instanceof Error ? err.name : "unknown";
}
