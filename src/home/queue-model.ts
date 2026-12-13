import type { Patient, QueueRow, Visit } from "../../shared/schemas/api.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import { fmtMinutes } from "../lib/format.ts";

/** The doctor's queue for one day, in the order the page shows it (docs/product.md). */
export type QueueLayout = {
  /** Today's visits in consultation, the one called last first: the patient in the chair leads. */
  withYou: QueueRow[];
  /** Today's visits still waiting, by token. */
  waiting: QueueRow[];
  /** The first patient waiting: whom "Call next" and N bring in. */
  next: QueueRow | null;
  /** Today's finished visits (done or no-show), the latest first. */
  seen: QueueRow[];
  /** Visits from earlier days, as the server lists them (newest day first). */
  earlier: QueueRow[];
};

const byToken = (a: QueueRow, b: QueueRow) => a.visit.tokenNo - b.visit.tokenNo;

export function layoutQueue(rows: QueueRow[], today: string): QueueLayout {
  const todays = rows.filter((r) => r.visit.visitDate === today);
  const withYou = todays
    .filter((r) => r.visit.status === "in_consultation")
    .sort((a, b) => (b.visit.startedAt ?? "").localeCompare(a.visit.startedAt ?? "") || byToken(a, b));
  const waiting = todays.filter((r) => r.visit.status === "waiting").sort(byToken);
  const seen = todays
    .filter((r) => r.visit.status === "done" || r.visit.status === "no_show")
    .sort((a, b) => (b.visit.confirmedAt ?? "").localeCompare(a.visit.confirmedAt ?? "") || byToken(a, b));
  return {
    withYou,
    waiting,
    next: waiting[0] ?? null,
    seen,
    earlier: rows.filter((r) => r.visit.visitDate !== today),
  };
}

/**
 * The token "Add a patient" offers: the next free one today (tokens are per day). A signed-in doctor's hospital
 * passes the server's next token, as another hospital's tokens are not on this queue.
 */
export function suggestToken(rows: QueueRow[], today: string, serverNext: number | null): number {
  if (serverNext) return serverNext;
  return Math.max(0, ...rows.filter((r) => r.visit.visitDate === today).map((r) => r.visit.tokenNo)) + 1;
}

/** "Good morning" before noon, "Good afternoon" until 5 pm, else "Good evening" (also after midnight). */
export function greeting(hour: number): string {
  if (hour >= 4 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

/** "Dr Vikram Shetty" → "Dr Vikram". A name that starts with an initial ("Dr A. Rao") stays whole. */
export function doctorShortName(name: string): string {
  const full = name.trim().replace(/\s+/g, " ");
  const m = /^Dr\.?\s+(\S+)/i.exec(full);
  if (!m) return full;
  const first = m[1]!.replace(/\.$/, "");
  return first.length < 2 ? full : `Dr ${first}`;
}

/**
 * The page title: "Good morning, Dr Vikram." for the signed-in doctor, else the hospital's doctor. A demo with no
 * one signed in names no one ("Good morning, doctor."), as its header says "Not signed in".
 */
export function greetLine(
  hour: number,
  cfg: { demo: boolean; signedInDoctor: { name: string } | null; doctor: { name: string } },
): string {
  const name = cfg.signedInDoctor?.name ?? (cfg.demo ? null : cfg.doctor.name);
  return `${greeting(hour)}, ${name ? doctorShortName(name) : "doctor"}.`;
}

/**
 * Age, sex and language in words, as the consult's strip writes them: "38, man, Kannada", or with `speaks`
 * "72, woman, speaks Tamil". Unknown parts are left out.
 */
export function facts(p: Pick<Patient, "ageYears" | "sex" | "preferredLanguage">, speaks = false): string {
  const sex = p.sex === "M" ? "man" : p.sex === "F" ? "woman" : null;
  const lang = languageName(p.preferredLanguage);
  return [p.ageYears == null ? null : String(p.ageYears), sex, lang && speaks ? `speaks ${lang}` : lang]
    .filter(Boolean)
    .join(", ");
}

/** The line under a row's name: "52, man, Hindi. Returning patient." */
export function rowFacts(r: Pick<QueueRow, "patient" | "returning">): string {
  const f = facts(r.patient);
  return [f ? `${f}.` : "", r.returning ? "Returning patient." : ""].filter(Boolean).join(" ");
}

/** What follows "Patients waiting: N." under the greeting. */
export function nextText(q: Pick<QueueLayout, "withYou" | "next">): string {
  if (q.next) return `Next is token ${q.next.visit.tokenNo}.`;
  return q.withYou.length ? "No one else is waiting." : "Add a patient by voice when they arrive.";
}

/**
 * The words at the end of a row. A finished visit says how long it took, never a bare clock time;
 * `time` writes a clock time ("9:12 am").
 */
export function waitText(
  v: Pick<Visit, "status" | "arrivedAt" | "durationSeconds">,
  time: (iso: string) => string,
): string {
  switch (v.status) {
    case "in_consultation":
      return "With you";
    case "waiting":
      return v.arrivedAt ? `Arrived ${time(v.arrivedAt)}` : "Waiting";
    case "no_show":
      return "Did not come";
    case "done":
      return v.durationSeconds == null ? "Done" : `Done in ${fmtMinutes(v.durationSeconds)}`;
  }
}
