import type { LangCode } from "../schemas/api.ts";
import {
  emptyNote,
  type AdviceItem,
  type ConsultationNote,
  type FollowUp,
  type RxItem,
} from "../schemas/note.ts";
import { checkFaithful } from "../clinical/faithful.ts";
import { rxDisplayName } from "../clinical/readback.ts";
import { numbersIn } from "../clinical/verify.ts";
import { namesIn } from "./drug-classes.ts";

/**
 * Checks for a machine translation of an English text the server already trusts (CH-12, decision 3): an answer
 * from her record, a grounded summary, or her doctor's reply. The translation must keep every number written
 * in the English (and add none), keep every medicine name in English letters (names are never translated),
 * and be of a sane length; with the prescription rows the English is about, it must also pass `checkFaithful`
 * (dose, times of day, duration on each medicine's line) no worse than the English itself. A translation that
 * fails is not shown: she gets the English with a note.
 */

export type TranslationCheck = { ok: boolean; problems: string[] };

export type TranslationInput = {
  english: string;
  translated: string;
  /** The language of `translated`. */
  lang: LangCode;
  /** The prescription rows the English is about (only those it names are checked). */
  rx?: readonly RxItem[];
  /** Their visit's advice and follow-up: numbers these hold may appear. */
  advice?: readonly AdviceItem[];
  followUp?: FollowUp | null;
};

/** A note holding only some rows of a plan, for `checkFaithful`. */
export function pseudoNote(
  rx: readonly RxItem[],
  advice: readonly AdviceItem[] = [],
  followUp: FollowUp | null = null,
): ConsultationNote {
  const note = emptyNote();
  note.plan.rx = [...rx];
  note.plan.advice = [...advice];
  note.plan.followUp = followUp;
  return note;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A name in English letters, not inside a longer word. */
const latin = (name: string) => new RegExp(`(?<![A-Za-z])${escape(name)}(?![A-Za-z])`, "i");
const key = (n: number) => Math.round(n * 1000) / 1000;

/** The medicine names an English text uses: its rows' names, and known medicines it names. */
function medicineNames(english: string, rx: readonly RxItem[]): string[] {
  const names = new Set<string>();
  for (const row of rx) {
    const name = rxDisplayName(row);
    if (/[A-Za-z]/.test(name) && latin(name).test(english)) names.add(name);
  }
  for (const generic of namesIn(english))
    if (latin(generic).test(english) && ![...names].some((n) => n.toLowerCase().includes(generic)))
      names.add(generic);
  return [...names];
}

export function checkTranslation(input: TranslationInput): TranslationCheck {
  const english = input.english.trim();
  const translated = input.translated.trim();
  if (!translated) return { ok: false, problems: ["empty"] };
  const problems = new Set<string>();

  // Numbers: "a tablet" may become a word in her language; "1 tablet", "108" and dates must stay.
  const required = new Set(numbersIn(english.replace(/(?<![A-Za-z])(?:a|an)(?![A-Za-z])/gi, " ")).map(key));
  const allowed = new Set([...required, ...numbersIn(english).map(key)]);
  const found = new Set(numbersIn(translated).map(key));
  for (const n of required) if (!found.has(n)) problems.add(`missing number ${n}`);
  for (const n of found) if (!allowed.has(n)) problems.add(`unexpected number ${n}`);

  const rx = input.rx ?? [];
  for (const name of medicineNames(english, rx))
    if (!latin(name).test(translated)) problems.add(`missing drug ${name}`);

  const ratio = [...translated].length / Math.max(1, [...english].length);
  if (ratio < 0.3 || ratio > 4) problems.add("length");

  const named = rx.filter((row) => {
    const name = rxDisplayName(row);
    return /[A-Za-z]/.test(name) && latin(name).test(english);
  });
  if (named.length) {
    const note = pseudoNote(named, input.advice ?? [], input.followUp ?? null);
    const before = new Set(checkFaithful(english, note, "en-IN").problems);
    for (const p of checkFaithful(translated, note, input.lang).problems) if (!before.has(p)) problems.add(p);
  }
  return { ok: problems.size === 0, problems: [...problems] };
}
