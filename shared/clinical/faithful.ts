import type { LangCode } from "../schemas/api.ts";
import type { ConsultationNote, RxItem } from "../schemas/note.ts";
import { WORDS } from "../i18n/instructions.ts";
import { escapeRe } from "../parse/words.ts";
import { rxDisplayName } from "./readback.ts";
import { numbersIn } from "./verify.ts";

/*
 * The faithfulness check for patient instructions written by a machine (the LLM, or the speech
 * service's translation of the English template). The text must name every confirmed medicine and,
 * on that medicine's own line, its dose, its times of day and its duration, with no number the plan
 * does not have (BUG-074). Numbers are read like the grounding guard reads them: digits of any
 * script and number words. A text that fails is not shown; the native template is used instead.
 */

type Slot = "morning" | "afternoon" | "night";
const SLOTS: Slot[] = ["morning", "afternoon", "night"];

/** Common words for a time of day besides the template's own ("subah-shaam" is morning and night). */
const MORE_SLOT_WORDS: Partial<Record<LangCode, Partial<Record<Slot, string[]>>>> = {
  "en-IN": { afternoon: ["noon", "midday"], night: ["evening", "bedtime"] },
  "hi-IN": { night: ["शाम"] },
};

function norm(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .toLowerCase();
}

/** Time-of-day words of `lang`, or of every language when it is not known. Bedtime counts as night. */
function slotWords(lang: LangCode | undefined): Record<Slot, string[]> {
  const out: Record<Slot, string[]> = { morning: [], afternoon: [], night: [] };
  for (const l of lang ? [lang] : (Object.keys(WORDS) as LangCode[])) {
    const w = WORDS[l];
    out.morning.push(w.morning);
    out.afternoon.push(w.afternoon);
    out.night.push(w.night, w.bedtime);
    for (const s of SLOTS) out[s].push(...(MORE_SLOT_WORDS[l]?.[s] ?? []));
  }
  for (const s of SLOTS) out[s] = out[s].map(norm);
  return out;
}

/** Latin words match as whole words ("noon" is not in "afternoon"); Indic words as written. */
function says(text: string, word: string): boolean {
  return /^[a-z ]+$/.test(word) ? new RegExp(`\\b${word}\\b`).test(text) : text.includes(word);
}

function slotsIn(text: string, words: Record<Slot, string[]>): Set<Slot> {
  const t = norm(text);
  return new Set(SLOTS.filter((s) => words[s].some((w) => says(t, w))));
}

/** The times of day the plan gives a medicine; null when it gives none to check (no 3-part pattern). */
function expectedSlots(rx: RxItem): Set<Slot> | null {
  if (rx.frequency === "SOS" || rx.frequency === "STAT") return new Set();
  const parts = rx.pattern?.split("-") ?? [];
  return parts.length === 3 ? new Set(SLOTS.filter((_, i) => parts[i] !== "0")) : null;
}

/** Every number the plan gives a medicine, including how many times a day its pattern means. */
function rxNumbers(rx: RxItem): number[] {
  const parts = rx.pattern?.split("-") ?? [];
  const perDay = parts.length === 3 ? parts.filter((p) => p !== "0").length : parts.length;
  return [
    ...numbersIn(rx.strength ?? ""),
    ...numbersIn(rx.dose ?? ""),
    ...numbersIn(rx.pattern ?? ""),
    ...(rx.durationValue != null ? [rx.durationValue] : []),
    ...numbersIn(rx.instructions ?? ""),
    ...(perDay > 0 ? [perDay] : []),
  ];
}

/** Numbers a line that names no medicine may hold: any number in the confirmed plan, test names ("B12") too. */
function allowedNumbers(note: ConsultationNote): Set<number> {
  const fu = note.plan.followUp;
  return new Set([
    ...note.plan.rx.flatMap(rxNumbers),
    ...(fu?.afterValue != null ? [fu.afterValue] : []),
    ...numbersIn(fu?.condition ?? ""),
    ...note.plan.advice.flatMap((a) => numbersIn(a.text)),
    ...note.plan.investigations.flatMap((i) => numbersIn(i.name)),
    ...numbersIn(note.plan.referral?.to ?? ""),
  ]);
}

type Named = { rx: RxItem; name: string; re: RegExp };
type Piece = { text: string; rx: RxItem[] };

/** Lines; a text on one line (a translation joins them) is split into sentences instead. */
function segmentsOf(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length > 1) return lines;
  return text
    .split(/(?<=[.!?।॥])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Each segment, cut where a medicine is named, so two medicines on one line are checked apart. */
function piecesOf(text: string, named: Named[]): Piece[] {
  const out: Piece[] = [];
  for (const seg of segmentsOf(text)) {
    const hits = named.flatMap((n) => [...seg.matchAll(n.re)].map((m) => ({ at: m.index, rx: n.rx })));
    const starts = [...new Set(hits.map((h) => h.at))].sort((a, b) => a - b);
    if (!starts.length) out.push({ text: seg, rx: [] });
    starts.forEach((at, k) =>
      out.push({
        text: seg.slice(k === 0 ? 0 : at, starts[k + 1] ?? seg.length),
        rx: hits.filter((h) => h.at === at).map((h) => h.rx),
      }),
    );
  }
  return out;
}

export function checkFaithful(
  text: string,
  note: ConsultationNote,
  lang?: LangCode,
): { ok: boolean; problems: string[] } {
  const problems = new Set<string>();
  const named: Named[] = note.plan.rx
    .map((rx) => ({ rx, name: rxDisplayName(rx) }))
    .filter((n) => /[\p{L}\p{N}]/u.test(n.name))
    .map((n) => ({
      ...n,
      // Not inside a longer Latin word: CETIRIZINE is not named by LEVOCETIRIZINE.
      re: new RegExp(`(?<![A-Za-z])${escapeRe(n.name)}(?![A-Za-z])`, "gi"),
    }));
  // Medicine names are left out when reading numbers and times of day ("VITAMIN B12").
  const unnamed = (s: string) => named.reduce((acc, n) => acc.replace(n.re, " "), s);
  const pieces = piecesOf(text, named);
  const words = slotWords(lang);

  for (const { rx, name } of named) {
    const own = pieces.filter((p) => p.rx.includes(rx));
    if (!own.length) {
      problems.add(`missing drug ${name}`);
      continue;
    }
    const said = unnamed(own.map((p) => p.text).join("\n"));
    const nums = new Set(numbersIn(said));
    if (numbersIn(rx.dose ?? "").some((v) => !nums.has(v))) problems.add(`missing dose for ${name}`);
    if (rx.durationValue != null && !nums.has(rx.durationValue)) problems.add(`missing duration for ${name}`);
    const expected = expectedSlots(rx);
    if (!expected) continue;
    const found = slotsIn(said, words);
    for (const s of SLOTS) {
      if (expected.has(s) && !found.has(s)) problems.add(`missing ${s} for ${name}`);
      const bedtime = s === "night" && rx.timing === "bedtime";
      if (!expected.has(s) && found.has(s) && !bedtime) problems.add(`unexpected ${s} for ${name}`);
    }
  }

  const anyLine = allowedNumbers(note);
  for (const p of pieces) {
    const allowed = p.rx.length ? new Set(p.rx.flatMap(rxNumbers)) : anyLine;
    for (const n of numbersIn(unnamed(p.text))) if (!allowed.has(n)) problems.add(`unexpected number ${n}`);
  }
  return { ok: problems.size === 0, problems: [...problems] };
}
