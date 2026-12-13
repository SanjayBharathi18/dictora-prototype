import { durationLabel, frequencyLabel, timingLabel } from "../clinical/readback.ts";
import type { RxItem } from "../schemas/note.ts";
import { itemKey, itemName } from "./item-key.ts";

/**
 * A confirmed prescription row as the doctor wrote it, in English: the nearby list's `asPrescribed`
 * line. It holds the doctor's words only: the medicine, the dose, how often, when and for how long.
 */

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
