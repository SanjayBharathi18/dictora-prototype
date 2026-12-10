/**
 * User text (transcripts, dictation, utterances, names, note text) goes inside XML-style tags in the
 * LLM prompts. A "<" that starts something tag-like ("</dictation>", "<transcript", "< /x", "<!--")
 * becomes "‹", so the text can't close its own tag or open a new one (BUG-088).
 *
 * Nothing else changes: "SpO2 < 90" keeps its sign, every word stays for the model to read, and
 * grounding compares words only, so a quote of the escaped text still matches what was said.
 * Escape only what goes into a prompt: scripted-demo matching and grounding use the raw text.
 */
const TAG_START = /[<＜﹤](?=\s*[/!?]?\s*[\p{L}_])/gu;

export function promptText(text: string): string {
  return text.replace(TAG_START, "‹");
}
