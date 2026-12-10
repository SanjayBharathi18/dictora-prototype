/**
 * Whether one input event is dictated text arriving at once (Wispr Flow, a paste) that files itself,
 * rather than typing. A tablet keyboard's autocomplete or a spelling fix inserts one word in one
 * event and must not file the box mid-sentence (BUG-048).
 */
export function isDictationBurst(inputType: string, text: string | null | undefined): boolean {
  if (inputType === "insertFromPaste" || inputType === "insertFromDrop") return true;
  if (inputType !== "insertText" && inputType !== "insertReplacementText") return false;
  return (text ?? "").trim().split(/\s+/).filter(Boolean).length >= 2;
}
