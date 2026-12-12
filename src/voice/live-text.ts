import { carriesOn } from "../../shared/parse/carries-on.ts";

/**
 * Joins the box text and a new utterance. Each utterance ends at a pause, so it is a new sentence
 * unless it carries on the one before. Run together, "Get CBC" + "Steam inhalation twice a day"
 * lost both items in Rules mode; a full stop between "twice a day" and "for 3 days" would split
 * one prescription (BUG-113).
 */
export function joinUtterance(before: string, next: string): string {
  const a = before.trim();
  const b = next.trim();
  if (!a || !b) return a || b;
  if (carriesOn(b)) {
    // One sentence cut by a pause: drop the full stop the speech service put at the cut.
    const rest = /^[A-Z][a-z]/.test(b) ? b.charAt(0).toLowerCase() + b.slice(1) : b;
    return `${a.replace(/[.!?।]+$/, "")} ${rest}`;
  }
  return /[.!?।,;:]$/.test(a) ? `${a} ${b}` : `${a}. ${b}`;
}

/**
 * What a dictation box shows while the mic is live: the text that was already there (typed or
 * pasted, not yet filed), then the words the mic has settled on, then the words it is still
 * hearing. Filing the box starts over, so filed text never comes back with the next chunk.
 * Pure, so it is tested without a DOM (BUG-025, BUG-034).
 */
export function createLiveText() {
  let prefix = "";
  let finals = "";
  const join = (...parts: string[]) => parts.reduce(joinUtterance, "");
  return {
    /** The mic starts, or the doctor typed or pasted: keep what the box holds now. */
    keep(current: string): void {
      prefix = current.trim();
      finals = "";
    },
    /** The box was filed or cleared. */
    reset(): void {
      prefix = "";
      finals = "";
    },
    /** Text to show for words still being heard (replaced by the next call). */
    interim(text: string): string {
      return join(prefix, finals, text);
    },
    /** Text to show once words are final (kept for later chunks). */
    final(text: string): string {
      finals = join(finals, text);
      return join(prefix, finals);
    },
  };
}
