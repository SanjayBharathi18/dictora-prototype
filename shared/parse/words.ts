/** Small text helpers the parsers and quotes share: words in any script, escaped patterns, clipped text. */

/**
 * A whole word or phrase in any script. JavaScript's \b only knows ASCII letters, so "टोकन" or
 * "बुखार" needs Unicode lookarounds; vowel signs (\p{M}) count as part of a word (BUG-115).
 */
export function anyScriptWord(src: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${src.normalize("NFC")})(?![\\p{L}\\p{M}\\p{N}])`, "iu");
}

/** Text to match as it is inside a pattern: every pattern character escaped. */
export function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Text cut to at most `max` characters, the last one an ellipsis when it was longer. */
export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
