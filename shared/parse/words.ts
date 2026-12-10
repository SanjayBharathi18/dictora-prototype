/**
 * A whole word or phrase in any script. JavaScript's \b only knows ASCII letters, so "टोकन" or
 * "बुखार" needs Unicode lookarounds; vowel signs (\p{M}) count as part of a word (BUG-115).
 */
export function anyScriptWord(src: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${src.normalize("NFC")})(?![\\p{L}\\p{M}\\p{N}])`, "iu");
}
