import { h, icon, type IconName } from "./dom.ts";
import type { SourceKey, SourceLabel } from "../../shared/schemas/platform.ts";

/** Each source label keeps one look everywhere (C19): the chip class for its key. */
export const LABEL_CHIP: Record<SourceKey, string> = {
  doctor_confirmed: "verified",
  transcript: "info",
  patient_recording: "ai",
  ai_read_upload: "ai",
  abha_demo: "info",
  guest_note: "warn",
};

/** Each source label's icon. Only a doctor's confirmation has the shield with a tick: an item AI read and no doctor
    checked must not look checked (BUG-146). */
export const LABEL_ICON: Record<SourceKey, IconName> = {
  doctor_confirmed: "shield",
  transcript: "message",
  patient_recording: "mic",
  ai_read_upload: "file",
  abha_demo: "info",
  guest_note: "pencil",
};

/** A source label as its chip, with its icon. */
export function sourceChip(label: SourceLabel): HTMLElement {
  return h("span", { class: `chip ${LABEL_CHIP[label.key]}` }, icon(LABEL_ICON[label.key]), label.text);
}
