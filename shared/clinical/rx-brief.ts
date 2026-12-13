import type { RxItem } from "../schemas/note.ts";
import { amountText, rxDisplayName } from "./readback.ts";

/**
 * A prescription row in short, from its structured fields only (never the doctor's free text): how
 * much, how often, how long, and the last visit's one line. The pharmacy counter's table (dispense.ts) builds on
 * them. Each part is meant to stay on one line on screen.
 */

/** The doctor accepted this field as missing ("as directed"; docs/safety.md). */
function accepted(rx: Pick<RxItem, "overrides">, field: "dose" | "frequency" | "duration"): boolean {
  return rx.overrides.some((o) => o.kind === "missing_field" && o.field === field);
}

/** How much: the dose ("1 tablet"); none, accepted by the doctor, is "as directed". */
export function howMuch(rx: Pick<RxItem, "dose" | "overrides">): string | null {
  return rx.dose ?? (accepted(rx, "dose") ? "as directed" : null);
}

/** How often, said once: the pattern ("1-0-1"), else the frequency ("OD", "STAT"); SOS is "when needed". */
export function howOften(rx: Pick<RxItem, "frequency" | "pattern" | "overrides">): string | null {
  if (rx.frequency === "SOS") return rx.pattern ? `${rx.pattern} when needed` : "when needed";
  if (rx.pattern) return rx.pattern;
  if (rx.frequency && rx.frequency !== "OTHER") return rx.frequency;
  return accepted(rx, "frequency") ? "as directed" : null;
}

/** How long: the duration ("14 days"); none, accepted by the doctor, is "as directed"; else nothing. */
export function howLong(rx: Pick<RxItem, "durationValue" | "durationUnit" | "overrides">): string | null {
  if (rx.durationValue != null) return amountText(rx.durationValue, rx.durationUnit);
  return accepted(rx, "duration") ? "as directed" : null;
}

/** The parts that are there, each once ("as directed" for two fields is said once). */
function presentParts(parts: (string | null | undefined)[]): string[] {
  return [...new Set(parts.filter((p): p is string => Boolean(p)))];
}

/** The last visit's line for a medicine: name, strength, how often, how long ("TRAMADOL", "50 mg", "when needed"). */
export function rxBrief(rx: RxItem): string[] {
  return presentParts([rxDisplayName(rx), rx.strength, howOften(rx), howLong(rx)]);
}
