import type { ConsultationNote } from "../schemas/note.ts";
import { amountText, durationLabel, frequencyLabel, rxDisplayName, timingLabel } from "./readback.ts";

/**
 * The text sent to the patient's phone after the doctor confirms: the patient-language
 * instructions, then the medicine schedule in English (what the pharmacist reads), then
 * a link to hear it again. Built only from the confirmed note.
 */
export function shareMessage(args: {
  note: ConsultationNote;
  patientName: string;
  clinic: string;
  doctor: string;
  date: string;
  instructions: string | null;
  shareUrl: string | null;
}): string {
  const { note } = args;
  const lines: string[] = [
    `${args.clinic} · ${args.doctor}`,
    `Prescription for ${args.patientName} · ${args.date}`,
  ];
  if (args.instructions?.trim()) lines.push("", args.instructions.trim());
  if (note.plan.rx.length) {
    lines.push("", "Medicines:");
    note.plan.rx.forEach((r, i) => {
      const parts = [frequencyLabel(r), timingLabel(r.timing), durationLabel(r)].filter(
        (p) => p && p !== "—",
      );
      lines.push(
        `${i + 1}. ${rxDisplayName(r)}${r.strength ? ` ${r.strength}` : ""}${r.dose ? ` · ${r.dose}` : ""}${parts.length ? ` — ${parts.join(", ")}` : ""}`,
      );
    });
  }
  if (note.plan.investigations.length)
    lines.push("", `Tests: ${note.plan.investigations.map((t) => t.name).join(", ")}`);
  const fu = note.plan.followUp;
  if (fu)
    lines.push(
      "",
      `Follow-up: ${fu.afterValue != null ? `after ${amountText(fu.afterValue, fu.afterUnit)}` : "as advised"}${fu.condition ? ` (${fu.condition})` : ""}`,
    );
  if (args.shareUrl) lines.push("", `Listen again: ${args.shareUrl}`);
  lines.push("", "Doctor-verified record. AI-assisted transcription.");
  return lines.join("\n");
}

/**
 * The link that opens WhatsApp or the SMS app with the message filled in. iOS reads an SMS body
 * after "&", Android after "?" (BUG-054).
 */
export function sendLink(channel: "whatsapp" | "sms", phone: string, message: string, ios = false): string {
  const text = encodeURIComponent(message);
  return channel === "whatsapp"
    ? `https://wa.me/91${phone}?text=${text}`
    : `sms:+91${phone}${ios ? "&" : "?"}body=${text}`;
}

/** Accepts "98450 12345", "+91 98450-12345", "098450 12345" → "9845012345", else null. */
export function normalizeMobile(raw: string): string | null {
  const d = raw.replace(/\D/g, "").replace(/^(?:91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
