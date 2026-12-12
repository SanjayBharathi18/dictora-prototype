import { durationLabel, frequencyLabel, timingLabel } from "../clinical/readback.ts";
import { labelDate } from "../record/provenance.ts";
import type { RxItem } from "../schemas/note.ts";
import { itemKey, itemName } from "./item-key.ts";

/**
 * "Send prescription ahead" (CH-14.R5.3): the text she shares with a pharmacy so it can keep her medicines ready.
 * It is in English, which the pharmacist reads, and holds only the confirmed prescription: the doctor, the date and
 * each row as prescribed. She picks the app and the person; nothing is sent automatically, and no number is
 * filled in.
 */

export const BANNER = "Doctor-verified record. AI-assisted transcription.";

export type RxRow = Pick<
  RxItem,
  | "drugSpoken"
  | "generic"
  | "brand"
  | "strength"
  | "form"
  | "dose"
  | "frequency"
  | "pattern"
  | "timing"
  | "durationValue"
  | "durationUnit"
  | "instructions"
>;

/** One row as prescribed: "Paracetamol 650 mg tablet · 1 tablet — 1-1-1 (TDS), After food, 10 days". */
export function rxLine(rx: RxRow): string {
  const name = itemName(rx, itemKey(rx), rx.form);
  const when = [frequencyLabel(rx), timingLabel(rx.timing), durationLabel(rx)].filter((p) => p && p !== "—");
  return [
    `${name}${rx.dose ? ` · ${rx.dose}` : ""}`,
    when.length ? ` — ${when.join(", ")}` : "",
    rx.instructions?.trim() ? ` (${rx.instructions.trim()})` : "",
  ].join("");
}

export type SendAhead = {
  patientName: string;
  doctor: string | null;
  hospital: string | null;
  /** The visit date, `YYYY-MM-DD`. */
  date: string;
  /** Each row as prescribed (`rxLine`). */
  lines: readonly string[];
  /** The place it is for, as written in the source. */
  pharmacy: string | null;
};

export function sendAheadText(s: SendAhead): string {
  const by = [s.doctor, s.hospital, labelDate(s.date, "en-IN")].filter((p) => p && p.trim()).join(" · ");
  return [
    `Prescription for ${s.patientName}`,
    by,
    "",
    ...s.lines.map((l, i) => `${i + 1}. ${l}`),
    "",
    s.pharmacy
      ? `For ${s.pharmacy}: please keep these medicines ready.`
      : "Please keep these medicines ready.",
    BANNER,
  ].join("\n");
}

/** WhatsApp with the text and no number: she picks the chat. */
export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** The SMS app with the text and no number. iOS reads the body after "&", Android after "?" (BUG-054). */
export function smsLink(text: string, ios = false): string {
  return `sms:${ios ? "&" : "?"}body=${encodeURIComponent(text)}`;
}
