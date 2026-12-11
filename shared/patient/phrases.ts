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
  const parts: string[] = [];
  if (roman.length) parts.push(`(?<![a-z])(?:${roman.join("|")})`);
  if (native.length) parts.push(`(?:${native.join("|")})`.normalize("NFKC"));
  return new RegExp(parts.length ? parts.join("|") : "(?!)", flags);
}
