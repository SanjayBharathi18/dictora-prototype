import type { LlmQuickAdd } from "../../shared/schemas/llm.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import { isGrounded, tokens, valueSupported } from "../../shared/clinical/verify.ts";
import { promptText } from "./prompt-input.ts";

/*
 * Quick-add with the LLM (BUG-081 f). The rules parser's reading of a field always wins. The LLM
 * may fill a field the rules left empty, and only with something that was said: the name as words
 * of the utterance, numbers that were said, a word for the sex, the language's name. A name the
 * LLM transliterated from an Indian script can't be found in the utterance, so it is dropped too.
 */

type Field = keyof LlmQuickAdd;
const FIELDS: Field[] = ["tokenNo", "name", "ageYears", "sex", "phone", "abha", "language"];

const SEX_WORDS: Record<"M" | "F" | "O", string[]> = {
  M: [
    "male",
    "man",
    "boy",
    "gent",
    "gents",
    "gentleman",
    "purush",
    "aadmi",
    "admi",
    "ladka",
    "mard",
    "पुरुष",
    "आदमी",
    "लड़का",
    "मर्द",
    "m",
  ],
  F: ["female", "woman", "girl", "lady", "mahila", "aurat", "ladki", "महिला", "औरत", "लड़की", "स्त्री", "f"],
  O: ["other", "transgender", "अन्य"],
};

/** Other names a language is called by, besides its English and native names. */
const LANGUAGE_WORDS: Partial<Record<string, string[]>> = {
  "hi-IN": ["hinglish", "bhojpuri", "हिंदी"],
  "bn-IN": ["bangla"],
};

/** The utterance's digits run together: "98450 12345" and spoken digit words both give 9845012345. */
function digitStream(text: string): string {
  return tokens(text)
    .filter((t) => /^\d+$/.test(t))
    .join("");
}

function saidDigits(value: string, length: number, text: string): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length === length && digitStream(text).includes(digits);
}

function saidAnyWord(words: string[], said: Set<string>): boolean {
  return words.some((w) => tokens(w).every((t) => said.has(t)));
}

function grounded(field: Field, ai: LlmQuickAdd, text: string, said: Set<string>): boolean {
  switch (field) {
    case "name":
      return ai.name != null && ai.name.trim() !== "" && isGrounded(ai.name, text);
    case "tokenNo":
      return ai.tokenNo != null && valueSupported(ai.tokenNo, text);
    case "ageYears":
      return ai.ageYears != null && valueSupported(ai.ageYears, text);
    case "sex":
      return ai.sex != null && saidAnyWord(SEX_WORDS[ai.sex], said);
    case "phone":
      return ai.phone != null && saidDigits(ai.phone, 10, text);
    case "abha":
      return ai.abha != null && saidDigits(ai.abha, 14, text);
    case "language": {
      const lang = LANGUAGES.find((l) => l.code === ai.language);
      return (
        lang != null && saidAnyWord([lang.name, lang.native, ...(LANGUAGE_WORDS[lang.code] ?? [])], said)
      );
    }
  }
}

/**
 * The fields to show: the rules' reading, plus each LLM field that fills an empty one and was said.
 * `used` and `dropped` name the LLM fields kept and refused (for the mode and the log).
 */
export function groundQuickAdd(
  text: string,
  rules: LlmQuickAdd,
  ai: LlmQuickAdd,
): { fields: LlmQuickAdd; used: Field[]; dropped: Field[] } {
  const said = new Set(tokens(text));
  const fields: LlmQuickAdd = { ...rules };
  const used: Field[] = [];
  const dropped: Field[] = [];
  for (const f of FIELDS) {
    if (rules[f] != null || ai[f] == null) continue;
    if (grounded(f, ai, text, said)) {
      Object.assign(fields, {
        [f]: f === "phone" || f === "abha" ? String(ai[f]).replace(/\D/g, "") : ai[f],
      });
      used.push(f);
    } else dropped.push(f);
  }
  return { fields, used, dropped };
}

/** The LLM's input: the utterance can't close its tag or open another (BUG-088). */
export function quickAddPrompt(text: string): string {
  return `<utterance>${promptText(text)}</utterance>`;
}
