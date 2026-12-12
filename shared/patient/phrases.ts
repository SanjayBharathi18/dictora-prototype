/**
 * Phrase matching for the assistant's rules (CH-12): one spelling for her words, and one way to build a
 * pattern from phrases in English letters and in Indian scripts. Shared by the emergency, intent, drug-class,
 * topic and feeling rules.
 */

/** One spelling for the same words: NFKC, no invisible joiners, lower case, clauses split by " | ". */
export function normalizeForRules(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[.,!?;:।॥|()"“”[\]{}—–]+/g, " | ")
    .replace(/[-_/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A pattern from phrases (regular-expression sources) typed in English letters, each starting at a word's
 * start, and phrases in Indian scripts, which may start inside a word (they take endings and joined words).
 * Run it on `normalizeForRules` text.
 */
export function phraseRe(roman: readonly string[], native: readonly string[] = [], flags = "u"): RegExp {
  return new RegExp(phraseSource(roman, native), flags);
}

/** The source of `phraseRe`, for a larger pattern built around it. With no phrases it matches nothing. */
export function phraseSource(roman: readonly string[], native: readonly string[] = []): string {
  const parts: string[] = [];
  if (roman.length) parts.push(`(?<![a-z])(?:${roman.join("|")})`);
  if (native.length) parts.push(`(?:${native.join("|")})`.normalize("NFKC"));
  return parts.length ? parts.join("|") : "(?!)";
}

/** Common English words: two of them (or every word of a short question) make a question English. */
const ENGLISH = new Set(
  (
    "the a an is are was am my me i you your it this that what when where which who why how can could should " +
    "would will do does did have has had take taking took tablet tablets medicine medicines pill doctor next " +
    "visit after before food day days morning night time again about tell please much many long often stop " +
    "start pain old new not no yes and or for with of to in on at from be been get got feel feeling thank " +
    "thanks hello hi knee leg since yesterday today swollen better same worse sugar blood"
  ).split(" "),
);

/**
 * Typed in English (not Hinglish or Tanglish)? Any Indian script says no; otherwise most of its words must be
 * common English ones ("Can I take my old pain tablet?" yes; "sugar mathirai eppo?" and "BP ki goli kab?" no).
 */
export function looksEnglish(text: string): boolean {
  if (/[ऀ-෿]/u.test(text)) return false;
  const words = normalizeForRules(text).match(/[a-z]+/g) ?? [];
  if (!words.length) return false;
  const hits = words.filter((w) => ENGLISH.has(w)).length;
  return hits >= 2 ? hits / words.length >= 0.5 : words.length <= 2 && hits === words.length;
}
