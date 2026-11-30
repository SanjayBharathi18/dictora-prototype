import type { ConsultationNote } from "../schemas/note.ts";
import { rxDisplayName } from "./readback.ts";

function numbersIn(text: string | null | undefined): string[] {
  if (!text) return [];
  return [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]);
}

export function allowedNumbers(note: ConsultationNote): Set<string> {
  const nums = new Set<string>();
  for (const rx of note.plan.rx) {
    for (const n of [
      ...numbersIn(rx.strength),
      ...numbersIn(rx.dose),
      ...numbersIn(rx.pattern),
      ...numbersIn(rx.durationValue?.toString()),
      ...numbersIn(rx.instructions),
      ...numbersIn(rx.generic),
    ])
      nums.add(n);
  }
  for (const n of numbersIn(note.plan.followUp?.afterValue?.toString())) nums.add(n);
  for (const a of note.plan.advice) for (const n of numbersIn(a.text)) nums.add(n);
  return nums;
}

export function checkFaithful(text: string, note: ConsultationNote): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  for (const rx of note.plan.rx) {
    const name = rxDisplayName(rx);
    if (!text.toUpperCase().includes(name)) problems.push(`missing drug ${name}`);
    if (rx.durationValue != null && !numbersIn(text).includes(String(rx.durationValue)))
      problems.push(`missing duration for ${name}`);
  }
  const allowed = allowedNumbers(note);
  const westernDigits = text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  for (const n of numbersIn(westernDigits)) {
    if (!allowed.has(n)) problems.push(`unexpected number ${n}`);
  }
  return { ok: problems.length === 0, problems };
}
