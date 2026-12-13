import type { RxItem } from "../schemas/note.ts";
import { timingLabel } from "./readback.ts";
import { howLong, howMuch } from "./rx-brief.ts";

/**
 * A prescription row as the pharmacy counter reads it (the table of an open order on `/pharmacy/`): how many to hand
 * over, how much at a time, food, when in the day and how long. Only the row's structured fields count, never the
 * doctor's free text. A value that cannot be known from them is null, and the table shows a dash.
 */
export type CounterRow = {
  /** The total to hand over: "10 tablets", "2½ tablets", "75 ml". */
  quantity: string | null;
  /** How much at a time, as the doctor said it: "1 tablet"; "as directed" when the doctor accepted none. */
  dose: string | null;
  /** "After food", "Before food", "With food", "Empty stomach" or "Any time". */
  food: string | null;
  /** "Morning, night", "When needed", "Twice a day", "Bedtime". */
  when: string | null;
  /** The dose pattern ("1-0-1") when the row has one, set in mono next to `when`. */
  pattern: string | null;
  /** "5 days", "as directed". */
  duration: string | null;
};

const FRACTION: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };
const GLYPH: Record<number, string> = { 0.25: "¼", 0.5: "½", 0.75: "¾" };

/** "1", "1.5", "½", "1½" as a number; anything else is null. */
function amount(text: string): number | null {
  const m = /^(\d+(?:\.\d+)?)?([½¼¾])?$/.exec(text.trim());
  if (!m || (!m[1] && !m[2])) return null;
  return (m[1] ? Number(m[1]) : 0) + (m[2] ? FRACTION[m[2]]! : 0);
}

/** Units a counter counts out. A teaspoon, a puff or a drop is not counted: the quantity stays unknown. */
const UNIT: [RegExp, string][] = [
  [/^(tablets?|tabs?|goli)$/i, "tablet"],
  [/^(capsules?|caps?)$/i, "capsule"],
  [/^sachets?$/i, "sachet"],
  [/^ml$/i, "ml"],
];

/** The dose as an amount and a unit: "1 tablet" → 1 tablet, "½ tablet" → 0.5 tablet, "5 ml" → 5 ml. */
function doseAmount(dose: string | null): { n: number; unit: string } | null {
  const m = /^\s*([\d.½¼¾]+)\s*([a-z]+)\s*$/i.exec(dose ?? "");
  if (!m) return null;
  const n = amount(m[1]!);
  const unit = UNIT.find(([re]) => re.test(m[2]!))?.[1];
  return n && n > 0 && unit ? { n, unit } : null;
}

/** A dose pattern's slots as numbers ("1-0-1" → [1, 0, 1]); null when there is no three- or four-part pattern. */
function slots(pattern: string | null): number[] | null {
  const parts = (pattern ?? "").split(/\s*-\s*/);
  if (parts.length !== 3 && parts.length !== 4) return null;
  const nums = parts.map((p) => (p === "0" ? 0 : amount(p)));
  return nums.every((n) => n !== null) ? (nums as number[]) : null;
}

/** Doses a day when there is no pattern. SOS, STAT, WEEKLY and OTHER have no daily count. */
const PER_DAY: Partial<Record<NonNullable<RxItem["frequency"]>, number>> = {
  OD: 1,
  BD: 2,
  TDS: 3,
  QID: 4,
  HS: 1,
  Q4H: 6,
  Q6H: 4,
  Q8H: 3,
};

/**
 * How many times a day. A pattern's slot is how many at that time, so it must agree with the dose: 1-0-1 with
 * "1 tablet" (or with "2 tablets", the pattern "twice a day" gives) is twice a day, and ½-0-½ with "½ tablet" is too.
 * A pattern that says other amounts than the dose ("2-0-2" with "1 tablet", or "1-0-2") leaves the count unknown.
 */
function timesPerDay(rx: Pick<RxItem, "frequency" | "pattern">, each: number): number | null {
  const s = slots(rx.pattern);
  if (s) {
    const on = s.filter((n) => n > 0);
    return on.length && (on.every((n) => n === 1) || on.every((n) => n === each)) ? on.length : null;
  }
  return rx.frequency ? (PER_DAY[rx.frequency] ?? null) : null;
}

/** How many days the course runs, as the doctor said it: days ×1, weeks ×7, months ×30; null when not said. */
function days(rx: Pick<RxItem, "durationValue" | "durationUnit">): number | null {
  if (rx.durationValue == null || rx.durationValue <= 0 || !rx.durationUnit) return null;
  return rx.durationValue * (rx.durationUnit === "months" ? 30 : rx.durationUnit === "weeks" ? 7 : 1);
}

/** "10 tablets", "1 tablet", "2½ tablets", "½ tablet", "37.5 ml". */
function quantityText(n: number, unit: string): string {
  const total = Math.round(n * 100) / 100;
  if (unit === "ml") return `${total} ml`;
  const whole = Math.floor(total);
  const glyph = GLYPH[Math.round((total - whole) * 100) / 100];
  if (total !== whole && !glyph) return `${total} ${unit}s`;
  const number = glyph ? `${whole || ""}${glyph}` : String(whole);
  return `${number} ${total > 1 ? `${unit}s` : unit}`;
}

/**
 * The total to hand over: the dose × the times a day × the days, or the dose once for STAT. Null whenever one of them
 * is not known: no countable dose, when needed (SOS), no duration, or a pattern that disagrees with the dose. Weekly
 * counts only for a course given in weeks.
 */
export function dispenseQuantity(rx: RxItem): string | null {
  const each = doseAmount(rx.dose);
  if (!each) return null;
  if (rx.frequency === "STAT") return quantityText(each.n, each.unit);
  if (rx.frequency === "WEEKLY")
    return rx.durationUnit === "weeks" && rx.durationValue != null && rx.durationValue > 0
      ? quantityText(each.n * rx.durationValue, each.unit)
      : null;
  if (rx.frequency === "SOS") return null;
  const perDay = timesPerDay(rx, each.n);
  const d = days(rx);
  return perDay && d ? quantityText(each.n * perDay * d, each.unit) : null;
}

const SLOTS_3 = ["morning", "afternoon", "night"];
const SLOTS_4 = ["morning", "noon", "evening", "night"];

const FREQUENCY_WORDS: Partial<Record<NonNullable<RxItem["frequency"]>, string>> = {
  OD: "Once a day",
  BD: "Twice a day",
  TDS: "Three times a day",
  QID: "Four times a day",
  HS: "Bedtime",
  Q4H: "Every 4 hours",
  Q6H: "Every 6 hours",
  Q8H: "Every 8 hours",
  WEEKLY: "Once a week",
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const slotNumber = (n: number) => GLYPH[n] ?? String(n);

/**
 * When in the day: the pattern's times ("1-0-1" → "Morning, night"; with other amounts at different times,
 * "Morning 1, night 2"), else the frequency in words. Taken at bedtime, the night dose is "bedtime".
 */
export function whenInDay(rx: Pick<RxItem, "frequency" | "pattern" | "timing">): string | null {
  if (rx.frequency === "SOS") return "When needed";
  if (rx.frequency === "STAT") return "Now, once";
  const bedtime = rx.timing === "bedtime";
  const s = slots(rx.pattern);
  if (s) {
    const names = s.length === 3 ? SLOTS_3 : SLOTS_4;
    const on = s.flatMap((n, i) =>
      n > 0 ? [{ n, name: bedtime && i === s.length - 1 ? "bedtime" : names[i]! }] : [],
    );
    if (!on.length) return null;
    const same = on.every((x) => x.n === on[0]!.n);
    return capital(on.map((x) => (same ? x.name : `${x.name} ${slotNumber(x.n)}`)).join(", "));
  }
  if (bedtime && (rx.frequency === "OD" || rx.frequency === "HS")) return "Bedtime";
  return rx.frequency ? (FREQUENCY_WORDS[rx.frequency] ?? null) : null;
}

/** Food, from the timing: bedtime is a time of day, so it goes to `when` instead. */
function food(timing: RxItem["timing"]): string | null {
  return timing && timing !== "bedtime" ? timingLabel(timing) : null;
}

/** The counter's columns for one row of the prescription. */
export function counterRow(rx: RxItem): CounterRow {
  return {
    quantity: dispenseQuantity(rx),
    dose: howMuch(rx),
    food: food(rx.timing),
    when: whenInDay(rx),
    pattern: slots(rx.pattern) ? rx.pattern : null,
    duration: howLong(rx),
  };
}
