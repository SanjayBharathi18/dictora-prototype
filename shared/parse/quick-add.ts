import type { LlmQuickAdd } from "../schemas/llm.ts";
import { LANGUAGES } from "../i18n/languages.ts";
import { asciiDigits, normalizeNumbers } from "./numbers.ts";
import { anyScriptWord } from "./words.ts";

/*
 * Quick add, read by rules: "Token 14, Ramesh Kumar, 45, male, phone 98450 12345" or the same in
 * Devanagari ("टोकन 15, सुनीता देवी, 42 साल, महिला"). JavaScript's \b only knows ASCII letters, so
 * words are matched with Unicode lookarounds, and vowel signs (\p{M}) stay in names (BUG-115).
 */

const word = anyScriptWord;

const LANG_WORDS: [RegExp, string][] = [
  ...LANGUAGES.map((l): [RegExp, string] => [word(`${l.name}|${l.native}`), l.code]),
  [word("hinglish|bhojpuri|हिंदी"), "hi-IN"],
  [word("bangla"), "bn-IN"],
];

const TOKEN_RE = word("(?:token|टोकन)\\s*(?:number|no\\.?|#|नंबर|नम्बर)?\\s*(\\d{1,4})");

const AGE_UNIT = "years?|yrs?|y|saal|sal|साल|वर्ष|बरस";
/** An age with its unit or its label wins over a bare number (a token said without "token"). */
const AGE_RES = [
  word(`(\\d{1,3})\\s*(?:${AGE_UNIT})(?:\\s*old)?`),
  word("(?:age|aged|umar|umr|उम्र|आयु)\\s*(?:is|:)?\\s*(\\d{1,3})"),
  word("(\\d{1,3})"),
];

const SEX_WORDS: [RegExp, "M" | "F" | "O"][] = [
  [word("female|woman|girl|lady|mahila|aurat|ladki|f|महिला|औरत|लड़की|स्त्री"), "F"],
  [word("male|man|boy|gent|purush|aadmi|ladka|m|पुरुष|आदमी|लड़का|मर्द"), "M"],
  [word("other|transgender|अन्य"), "O"],
];

const STOP_WORDS = new Set(
  [
    ..."token number no name age aged years year yrs yr old saal sal umar umr sex gender male female man woman boy girl lady gent mahila purush aurat aadmi ladka ladki other transgender phone mobile speaks language hinglish bhojpuri bangla is patient mr mrs ms shri smt".split(
      " ",
    ),
    ...LANGUAGES.flatMap((l) => [l.name.toLowerCase(), l.native]),
    ..."टोकन नंबर नम्बर नाम उम्र आयु साल वर्ष बरस पुरुष महिला आदमी औरत लड़का लड़की मर्द स्त्री अन्य फ़ोन फोन मोबाइल भाषा हिंदी है मरीज़ मरीज श्री श्रीमती कुमारी का की के और".split(
      " ",
    ),
  ].map((w) => w.normalize("NFC")),
);

export function parseQuickAdd(input: string): LlmQuickAdd {
  const text = normalizeNumbers(asciiDigits(input.normalize("NFC")).replace(/[–—]/g, "-"));
  const out: LlmQuickAdd = {
    tokenNo: null,
    name: null,
    ageYears: null,
    sex: null,
    phone: null,
    abha: null,
    language: null,
  };

  let rest = text;
  const tokenM = TOKEN_RE.exec(rest);
  if (tokenM) {
    out.tokenNo = Number(tokenM[1]);
    rest = rest.replace(tokenM[0], " ");
  }

  const digitsJoined = rest.replace(/(\d)[\s-]+(?=\d)/g, "$1");
  const phoneM = /\b(\d{10})\b/.exec(digitsJoined);
  if (phoneM) {
    out.phone = phoneM[1]!;
    rest = rest.replace(/(?:phone|mobile)?\s*(?:number)?\s*[\d\s-]{10,}/i, " ");
  }
  const abhaM = /\b(\d{14})\b/.exec(digitsJoined);
  if (abhaM) out.abha = abhaM[1]!;

  for (const re of AGE_RES) {
    const m = re.exec(rest);
    if (m && Number(m[1]) <= 120) {
      out.ageYears = Number(m[1]);
      rest = rest.replace(m[0], " ");
      break;
    }
  }

  // The first sex word said.
  let first = Infinity;
  for (const [re, sex] of SEX_WORDS) {
    const m = re.exec(rest);
    if (m && m.index < first) {
      first = m.index;
      out.sex = sex;
    }
  }

  for (const [re, code] of LANG_WORDS) {
    if (re.test(rest)) {
      out.language = code;
      break;
    }
  }

  const nameWords: string[] = [];
  for (const raw of rest.split(/[\s,]+/)) {
    const w = raw.replace(/[^\p{L}\p{M}.'-]/gu, "");
    if (!w) {
      if (nameWords.length) break;
      continue;
    }
    if (STOP_WORDS.has(w.toLowerCase()) || /\d/.test(raw)) {
      if (nameWords.length) break;
      continue;
    }
    nameWords.push(w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    if (nameWords.length === 4) break;
  }
  if (nameWords.length) out.name = nameWords.join(" ");
  return out;
}
