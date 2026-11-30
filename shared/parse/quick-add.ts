import type { LlmQuickAdd } from "../schemas/llm.ts";
import { normalizeNumbers } from "./numbers.ts";

const LANG_WORDS: [RegExp, string][] = [
  [/\b(hindi|hinglish|bhojpuri)\b/i, "hi-IN"],
  [/\bkannada\b/i, "kn-IN"],
  [/\btamil\b/i, "ta-IN"],
  [/\btelugu\b/i, "te-IN"],
  [/\b(bengali|bangla)\b/i, "bn-IN"],
  [/\bmarathi\b/i, "mr-IN"],
  [/\benglish\b/i, "en-IN"],
];

const SEX_RE = /\b(male|man|boy|purush|female|woman|girl|lady|mahila|other|m|f)\b/i;
const STOP_WORDS =
  /^(token|number|no|name|age|aged|years?|yrs?|old|saal|sex|gender|male|female|man|woman|phone|mobile|speaks|language|hindi|kannada|tamil|telugu|bengali|bangla|marathi|english|hinglish|bhojpuri|is|patient|mr|mrs|ms|shri|smt)$/i;

export function parseQuickAdd(input: string): LlmQuickAdd {
  const text = normalizeNumbers(input.replace(/[–—]/g, "-"));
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
  const tokenM = /\btoken\s*(?:number|no\.?|#)?\s*(\d{1,4})\b/i.exec(rest);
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

  const ageM = /\b(\d{1,3})\s*(?:years?|yrs?|y|saal)?(?:\s*old)?\b/i.exec(rest);
  if (ageM && Number(ageM[1]) <= 120) {
    out.ageYears = Number(ageM[1]);
    rest = rest.replace(ageM[0], " ");
  }

  const sexM = SEX_RE.exec(rest);
  if (sexM) {
    const s = sexM[1]!.toLowerCase();
    out.sex = /^(female|woman|girl|lady|mahila|f)$/.test(s) ? "F" : s === "other" ? "O" : "M";
  }

  for (const [re, code] of LANG_WORDS) {
    if (re.test(rest)) {
      out.language = code;
      break;
    }
  }

  const nameWords: string[] = [];
  for (const raw of rest.split(/[\s,]+/)) {
    const w = raw.replace(/[^\p{L}.'-]/gu, "");
    if (!w) {
      if (nameWords.length) break;
      continue;
    }
    if (STOP_WORDS.test(w) || /\d/.test(raw)) {
      if (nameWords.length) break;
      continue;
    }
    nameWords.push(w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    if (nameWords.length === 4) break;
  }
  if (nameWords.length) out.name = nameWords.join(" ");
  return out;
}
