import type { LangCode } from "../schemas/api.ts";
import type { CaptureMethod, CoverScheme, ReadMode } from "../schemas/cover.ts";
import type { Vars } from "../i18n/t.ts";
import { findProcedures } from "../record/procedures.ts";

/**
 * Pure helpers of the cover page (`src/me/views/cover.ts`, CH-13.R5): the answer's query, the card read back
 * before it is saved (R2.4), and her words turned into a procedure. Pure, so they are tested without a browser.
 */

/** The cards she can tap, in the order the page shows them. */
export const SCHEMES: readonly CoverScheme[] = ["pmjay", "vay_vandana", "abark", "none"];

/** Mirrors `Last4` in `shared/schemas/cover.ts`; the server checks it again with zod. */
export const LAST4_RE = /^[A-Za-z0-9]{4}$/;

/** "4821" → "4 8 2 1": read back digit by digit, never as a number. */
export function spacedDigits(last4: string): string {
  return [...last4].join(" ");
}

/** A last 4 from a photo or her words, kept only when it is 4 letters or digits. */
export function cleanLast4(v: string | null | undefined): string | null {
  const s = v?.trim() ?? "";
  return LAST4_RE.test(s) ? s.toUpperCase() : null;
}

/** `hospital=…&procedure=…&lang=…`, leaving out the empty ones (the route refuses an empty value). */
export function coverQuery(p: {
  hospital?: string | null;
  procedure?: string | null;
  lang: LangCode;
}): string {
  const q = new URLSearchParams();
  if (p.hospital) q.set("hospital", p.hospital);
  const proc = p.procedure?.trim().slice(0, 200);
  if (proc) q.set("procedure", proc);
  q.set("lang", p.lang);
  return q.toString();
}

/** What she said or typed → a procedure Dictora knows (its id), else her words for the "not known" answer. */
export function procedureChoice(words: string): string | null {
  const w = words.trim();
  if (!w) return null;
  return findProcedures(w)[0] ?? w.slice(0, 200);
}

/** A card about to be saved: read from a photo, said, tapped, or the demo card. */
export type CardDraft = {
  scheme: CoverScheme;
  last4: string | null;
  nameOnCard: string | null;
  method: CaptureMethod;
  mode: ReadMode;
};

/** The question read back before the card is saved: with its last 4 and name when they are known. */
export function confirmPrompt(c: CardDraft, tr: (key: string, vars?: Vars) => string): string {
  if (c.scheme === "none") return tr("p3.card.confirmNone");
  const scheme = tr(`p3.scheme.${c.scheme}`);
  if (c.last4 && c.nameOnCard)
    return tr("p3.card.confirmFull", { scheme, last4: spacedDigits(c.last4), name: c.nameOnCard });
  if (c.last4) return tr("p3.card.confirmLast4", { scheme, last4: spacedDigits(c.last4) });
  return tr("p3.card.confirmScheme", { scheme });
}

/** An ISO time → its date in India (YYYY-MM-DD): a card confirmed at 1 a.m. IST shows that day. */
export function istDate(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? iso.slice(0, 10) : new Date(ms + 330 * 60_000).toISOString().slice(0, 10);
}
