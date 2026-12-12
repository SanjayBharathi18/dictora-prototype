import type { RxItem } from "../schemas/note.ts";
import { amountText, rxDisplayName, timingLabel } from "./readback.ts";

/**
 * A prescription row in short, from its structured fields only (never the doctor's free text, BUG-135): how
 * much, how often, how long; the last visit's one line and the pharmacy counter's "how to take". Each part is
 * meant to stay on one line on screen.
 */

/** The doctor accepted this field as missing (hard rule 3: "as directed"). */
function accepted(rx: Pick<RxItem, "overrides">, field: "dose" | "frequency" | "duration"): boolean {
  return rx.overrides.some((o) => o.kind === "missing_field" && o.field === field);
}

/** How much: the dose ("1 tablet"); none, accepted by the doctor, is "as directed". */
function howMuch(rx: Pick<RxItem, "dose" | "overrides">): string | null {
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

/**
 * How to take it, as the pharmacy counter reads it: dose, how often, food, how long ("1 tablet", "1-1-1",
 * "after food", "10 days"). SOS is said once; a duration the doctor left out on purpose is "as directed".
 */
export function howToTake(rx: RxItem): string[] {
  const food = rx.timing ? timingLabel(rx.timing).toLowerCase() : null;
  return presentParts([howMuch(rx), howOften(rx), food, howLong(rx)]);
}
