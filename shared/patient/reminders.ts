import type { RxItem, FollowUp } from "../schemas/note.ts";
import type { CheckinAnswer, Dose, DoseStatus, FollowUpDue } from "../schemas/platform.ts";
import { addDays, daysBetween } from "../time/days.ts";

/**
 * Today's doses from her confirmed prescriptions. Pure: the same plans, day, clock and
 * check-ins always give the same doses.
 *
 *   Which:  the Rx rows of confirmed visits whose duration covers the day, counted from the visit
 *           date (no duration: 30 days). The same medicine in two visits: the newer visit's row.
 *   When:   pattern a-b-c → 08:00, 14:00, 20:00 for the non-zero slots (a-b-c-d → 08, 12, 16, 20);
 *           else OD 08:00 · BD 08:00, 20:00 · TDS 08:00, 14:00, 20:00 · QID 08, 12, 16, 20 ·
 *           HS 21:00. Taken at bedtime: the night dose is at 21:00. SOS, STAT, OTHER and the
 *           interval or weekly ones: no reminder.
 *   Status: due within ±60 minutes, missed once past that, upcoming before it. Her latest
 *           check-in for the dose wins ("unsure" leaves the time-based status).
 *   Course: which day of the course the day is ("for 14 days", 2 days after the visit → day 3 of
 *           14), only when the doctor said how long; the 30 days assumed otherwise are not shown.
 */
export type VisitPlan = {
  visitId: string;
  /** YYYY-MM-DD */
  visitDate: string;
  rx: RxItem[];
  followUp?: FollowUp | null;
  doctor?: string | null;
  hospital?: string | null;
};

export type CheckinLite = {
  visitId: string | null;
  rxItemId: string | null;
  dueAt: string;
  answer: CheckinAnswer;
  /** When it was given; the latest one counts. */
  createdAt: string;
};

const DUE_WINDOW_MS = 60 * 60_000;
const DEFAULT_COURSE_DAYS = 30;

const SLOTS_3 = ["08:00", "14:00", "20:00"];
const SLOTS_4 = ["08:00", "12:00", "16:00", "20:00"];
const BY_FREQUENCY: Partial<Record<NonNullable<RxItem["frequency"]>, string[]>> = {
  OD: ["08:00"],
  BD: ["08:00", "20:00"],
  TDS: SLOTS_3,
  QID: SLOTS_4,
  HS: ["21:00"],
};
const NO_REMINDER = new Set(["SOS", "STAT", "OTHER", "Q4H", "Q6H", "Q8H", "WEEKLY"]);

/** How many days the course runs: days ×1, weeks ×7, months ×30; none given = 30. */
export function courseDays(rx: Pick<RxItem, "durationValue" | "durationUnit">): number {
  if (rx.durationValue == null || rx.durationValue <= 0) return DEFAULT_COURSE_DAYS;
  const per = rx.durationUnit === "months" ? 30 : rx.durationUnit === "weeks" ? 7 : 1;
  return Math.ceil(rx.durationValue * per);
}

/** The clock times (HH:MM, IST) a row is taken at, or [] when it gets no reminder. */
export function doseTimes(rx: Pick<RxItem, "frequency" | "pattern" | "timing">): string[] {
  if (rx.frequency && NO_REMINDER.has(rx.frequency)) return [];
  const slots = (rx.pattern ?? "").split(/\s*-\s*/);
  let times: string[] | null = null;
  if (
    (slots.length === 3 || slots.length === 4) &&
    slots.every((x) => /^(\d+(\.\d+)?|½|¼|¾|\d\/\d)$/.test(x))
  ) {
    const at = slots.length === 3 ? SLOTS_3 : SLOTS_4;
    times = slots.flatMap((x, i) => (/^0+(\.0+)?$/.test(x) ? [] : [at[i]!]));
  } else if (rx.frequency) times = BY_FREQUENCY[rx.frequency] ?? null;
  if (!times) return [];
  if (rx.timing === "bedtime") {
    if (times.length === 1) return ["21:00"];
    times = times.map((t) => (t === "20:00" ? "21:00" : t));
  }
  return times;
}

const medicineKey = (rx: RxItem) => (rx.generic ?? rx.drugSpoken).trim().toLowerCase();

export function dosesForDay(
  rxByVisit: VisitPlan[],
  day: string,
  now: Date | number,
  checkins: CheckinLite[],
): Dose[] {
  const n = typeof now === "number" ? now : now.getTime();
  // Newest visit first, so its row for a medicine is the one kept.
  const visits = [...rxByVisit].sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  const seen = new Set<string>();
  const doses: Dose[] = [];
  for (const v of visits) {
    const age = daysBetween(v.visitDate, day);
    if (age === null || age < 0) continue;
    for (const rx of v.rx) {
      const key = medicineKey(rx);
      if (seen.has(key) || age >= courseDays(rx)) continue;
      seen.add(key);
      const said = rx.durationValue != null && rx.durationValue > 0 && rx.durationUnit !== null;
      const course = said ? { day: age + 1, days: courseDays(rx) } : null;
      for (const time of doseTimes(rx)) {
        const dueAt = `${day}T${time}:00+05:30`;
        doses.push({
          visitId: v.visitId,
          rxItemId: rx.id,
          medicine: rx.generic ?? rx.drugSpoken,
          dose: rx.dose,
          timing: rx.timing,
          dueAt,
          status: statusOf(v.visitId, rx.id, dueAt, n, checkins),
          strength: rx.strength,
          form: rx.form,
          course,
        });
      }
    }
  }
  return doses.sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.medicine.localeCompare(b.medicine));
}

function statusOf(
  visitId: string,
  rxItemId: string,
  dueAt: string,
  now: number,
  checkins: CheckinLite[],
): DoseStatus {
  const t = Date.parse(dueAt);
  const latest = checkins
    .filter((c) => c.visitId === visitId && c.rxItemId === rxItemId && Date.parse(c.dueAt) === t)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(-1);
  if (latest?.answer === "taken") return "taken";
  if (latest?.answer === "not_taken") return "not_taken";
  if (Math.abs(now - t) <= DUE_WINDOW_MS) return "due";
  return now > t ? "missed" : "upcoming";
}

/**
 * Follow-ups due from `day` to `day + withinDays`: the visit date plus the interval the doctor gave.
 * A follow-up with no interval has no date, and a visit with a later visit was already followed up.
 */
export function followUpsDue(visits: VisitPlan[], day: string, withinDays = 7): FollowUpDue[] {
  const latest = visits.reduce((m, v) => (v.visitDate > m ? v.visitDate : m), "");
  return visits
    .flatMap((v) => {
      const f = v.followUp;
      if (!f || f.afterValue == null || v.visitDate < latest) return [];
      const date = addDays(
        v.visitDate,
        courseDays({ durationValue: f.afterValue, durationUnit: f.afterUnit }),
      );
      const inDays = daysBetween(day, date);
      return inDays !== null && inDays >= 0 && inDays <= withinDays
        ? [
            {
              visitId: v.visitId,
              date,
              condition: f.condition,
              doctor: v.doctor ?? null,
              hospital: v.hospital ?? null,
            },
          ]
        : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
