import type { RxItem } from "../schemas/note.ts";
import { isTeenTy } from "./enrich.ts";

const FREQ_SPOKEN: Record<string, string> = {
  OD: "once daily",
  BD: "twice daily",
  TDS: "three times daily",
  QID: "four times daily",
  HS: "at bedtime",
  SOS: "only when needed",
  STAT: "immediately, one time",
  Q4H: "every 4 hours",
  Q6H: "every 6 hours",
  Q8H: "every 8 hours",
  WEEKLY: "once a week",
  OTHER: "",
};

const TIMING_SPOKEN: Record<string, string> = {
  after_food: "After food",
  before_food: "Before food",
  with_food: "With food",
  empty_stomach: "On an empty stomach",
  bedtime: "",
  any: "",
};

const SLOTS = ["morning", "afternoon", "night"];

function patternWords(pattern: string | null): string {
  if (!pattern) return "";
  const parts = pattern.split("-");
  if (parts.length === 4) return "four times a day";
  const slots = parts
    .map((p, i) => (p !== "0" ? (p === "1" ? SLOTS[i] : `${p === "½" ? "half" : p} at ${SLOTS[i]}`) : null))
    .filter(Boolean) as string[];
  if (!slots.length) return "";
  if (slots.length === 1) return slots[0] === "night" ? "at night" : `in the ${slots[0]}`;
  return slots.slice(0, -1).join(", ") + " and " + slots[slots.length - 1];
}

function spokenUnits(text: string): string {
  return text
    .replace(/\bmg\b/g, "milligram")
    .replace(/\bmcg\b/g, "microgram")
    .replace(/\bml\b/g, "millilitre")
    .replace(/\bg\b/g, "gram")
    .replace(/%/g, " percent")
    .replace(/½/g, "half");
}

function spellNumber(value: string): string {
  const n = value.split(/\s/)[0]!;
  return `${n}, ${n.split("").join(" ")}, ${value.slice(n.length).trim()}`.trim();
}

export function rxDisplayName(rx: Pick<RxItem, "generic" | "drugSpoken">): string {
  return (rx.generic ?? rx.drugSpoken).toUpperCase();
}

export function readBackText(rx: RxItem, index: number): string {
  const missing = rx.flags.find((f) => f.kind === "missing_field");
  const name = rxDisplayName(rx);
  if (missing) {
    return `${missing.field === "dose" ? "Dose" : missing.field === "frequency" ? "Frequency" : "Duration"} is not mentioned for ${name}. Please say the ${missing.field}.`;
  }
  const allergy = rx.flags.find((f) => f.kind === "allergy");
  if (allergy) return `Warning. ${allergy.message}. Please change or remove ${name}.`;
  const parts: string[] = [`Medicine ${index + 1}. ${name}`];
  if (rx.strength)
    parts[0] += " " + spokenUnits(isTeenTy(rx.strength) ? spellNumber(rx.strength) : rx.strength);
  if (rx.dose) parts.push(capitalizeFirst(spokenUnits(rx.dose.replace(/^1 /, "one "))));
  const freq = rx.frequency ? FREQ_SPOKEN[rx.frequency] : "";
  const pw = patternWords(rx.pattern);
  if (freq || pw)
    parts.push(capitalizeFirst([freq, pw && freq !== "at bedtime" ? pw : ""].filter(Boolean).join(", ")));
  if (rx.route && ["IM", "IV", "SC"].includes(rx.route)) {
    parts.push(rx.route === "IM" ? "Intramuscular" : rx.route === "IV" ? "Intravenous" : "Subcutaneous");
  }
  if (rx.timing && TIMING_SPOKEN[rx.timing]) parts.push(TIMING_SPOKEN[rx.timing]!);
  if (rx.durationValue != null && rx.durationUnit)
    parts.push(`For ${amountText(rx.durationValue, rx.durationUnit)}`);
  if (rx.instructions) parts.push(capitalizeFirst(rx.instructions));
  return parts.join(". ") + ". Is that correct?";
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function frequencyLabel(rx: Pick<RxItem, "frequency" | "pattern">): string {
  if (rx.pattern && rx.frequency && rx.frequency !== "OTHER") return `${rx.pattern} (${rx.frequency})`;
  return rx.pattern ?? rx.frequency ?? "—";
}

export function timingLabel(t: RxItem["timing"]): string {
  switch (t) {
    case "after_food":
      return "After food";
    case "before_food":
      return "Before food";
    case "with_food":
      return "With food";
    case "empty_stomach":
      return "Empty stomach";
    case "bedtime":
      return "Bedtime";
    case "any":
      return "Any time";
    default:
      return "—";
  }
}

export function durationLabel(rx: Pick<RxItem, "durationValue" | "durationUnit" | "frequency">): string {
  if (rx.durationValue == null || !rx.durationUnit)
    return rx.frequency === "SOS" ? "When needed" : rx.frequency === "STAT" ? "Once" : "—";
  return amountText(rx.durationValue, rx.durationUnit);
}

/** "for 14 days" when a duration was said, else null: "When needed" and "Once" are not durations. */
export function durationPhrase(rx: Pick<RxItem, "durationValue" | "durationUnit">): string | null {
  return rx.durationValue != null && rx.durationUnit
    ? `for ${amountText(rx.durationValue, rx.durationUnit)}`
    : null;
}

/** "1 day", "5 days", or "5" with no unit. Units are stored plural. */
export function amountText(value: number, unit: string | null): string {
  if (!unit) return String(value);
  return `${value} ${value === 1 ? unit.replace(/s$/, "") : unit}`;
}

export function formAbbrev(form: RxItem["form"]): string {
  switch (form) {
    case "tablet":
      return "TAB.";
    case "capsule":
      return "CAP.";
    case "syrup":
      return "SYP.";
    case "suspension":
      return "SUSP.";
    case "injection":
      return "INJ.";
    case "drops":
      return "DROPS";
    case "ointment":
      return "OINT.";
    case "cream":
      return "CREAM";
    case "gel":
      return "GEL";
    case "inhaler":
      return "INHALER";
    case "sachet":
      return "SACHET";
    case "gargle":
      return "GARGLE";
    default:
      return "";
  }
}
