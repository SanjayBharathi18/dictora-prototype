import { h, icon } from "./dom.ts";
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

/** A source label as its chip, with the shield. */
export function sourceChip(label: SourceLabel): HTMLElement {
  return h("span", { class: `chip ${LABEL_CHIP[label.key]}` }, icon("shield"), label.text);
}
