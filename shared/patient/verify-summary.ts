import { numbersIn } from "../clinical/verify.ts";
import { namesIn } from "./drug-classes.ts";

/**
 * Keeps only the summary sentences a trusted text supports (CH-12.R5, live education): each sentence comes
 * with the words of the fetched MedlinePlus text it rests on; the quote must be in that text, and the
 * sentence may add no number, no medicine and few words of its own. Pure.
 */

export type SummarySentence = { text: string; quote: string };

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^\p{L}\p{N}'%]+/gu, " ")
    .trim();

const STOP = new Set(
  (
    "the a an and or of to in on at for with is are was were be been it its this that these those your you " +
    "can may might will would could should have has had not no but if as by from than then there their they " +
    "them which who what when how also more most some such into about other over very often usually called"
  ).split(" "),
);

/** The words a sentence says (four letters or more, not filler). */
const contentWords = (s: string) =>
  norm(s)
    .split(" ")
    .filter((w) => w.length >= 4 && !STOP.has(w));

/** Is this sentence grounded in its quote, and the quote in the source? */
export function sentenceSupported(source: string, s: SummarySentence): boolean {
  const quote = norm(s.quote);
  if (quote.length < 12 || !norm(source).includes(quote)) return false;
  const quoteNums = new Set(numbersIn(s.quote));
  if (numbersIn(s.text).some((n) => !quoteNums.has(n))) return false;
  const quoteNames = new Set(namesIn(s.quote));
  if (namesIn(s.text).some((n) => !quoteNames.has(n))) return false;
  const words = contentWords(s.text);
  if (!words.length) return false;
  const inQuote = new Set(norm(s.quote).split(" "));
  const own = words.filter(
    (w) => !inQuote.has(w) && !inQuote.has(w.replace(/s$/, "")) && !inQuote.has(`${w}s`),
  );
  return own.length / words.length <= 0.4;
}

/** The supported sentences, in order, at most `max`. */
export function verifySummary(source: string, sentences: readonly SummarySentence[], max = 4): string[] {
  return sentences
    .filter((s) => sentenceSupported(source, s))
    .map((s) => s.text.trim())
    .filter(Boolean)
    .slice(0, max);
}

/** The opening sentences of the text itself (up to `max` characters): grounded by definition. */
export function leadSentences(text: string, max = 400): string {
  const flat = text
    .split("\n")
    .filter((l) => !l.trim().startsWith("-") && !/[?:]\s*$/.test(l.trim()))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const parts = flat.match(/[^.!?]+[.!?]+/g) ?? [flat];
  let out = "";
  for (const p of parts) {
    if (out && out.length + p.length > max) break;
    out += p;
  }
  return out.trim();
}
