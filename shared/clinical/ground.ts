function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

export function groundedScore(sourceText: string, input: string): number {
  const src = tokens(sourceText);
  if (!src.length) return 0;
  const inputSet = new Set(tokens(input));
  const hits = src.filter((t) => inputSet.has(t)).length;
  return hits / src.length;
}

export function isGrounded(sourceText: string, input: string, threshold = 0.6): boolean {
  return groundedScore(sourceText, input) >= threshold;
}

export function groundList<T extends { sourceText: string }>(
  items: T[],
  input: string,
): { kept: T[]; dropped: number } {
  const kept = items.filter((i) => isGrounded(i.sourceText, input));
  return { kept, dropped: items.length - kept.length };
}
