import type { LangCode } from "../../shared/schemas/api.ts";
import type { DurationUnit, RxItem } from "../../shared/schemas/note.ts";
import { WORDS, unitWord } from "../../shared/i18n/instructions.ts";
import { t } from "../../shared/i18n/t.ts";
import { doseTimes } from "../../shared/patient/reminders.ts";

/** One prescription row as the take-home page gets it (`GET /api/share/:code`): no ids, no notes. */
export type ShareRx = {
  name: string;
  strength: string | null;
  pattern: string | null;
  timing: RxItem["timing"];
  durationValue: number | null;
  durationUnit: DurationUnit | null;
  dose: string | null;
  frequency: RxItem["frequency"];
};

type SlotItem = {
  /** The medicine as the doctor wrote it: "APIXABAN 2.5 mg". */
  name: string;
  /** How to take it, in her language: "1 மாத்திரை, சாப்பிட்ட பிறகு". */
  how: string;
  /** For how long, in her language: "14 நாட்கள்". */
  duration: string;
};

export type Slot = {
  /** "08:00", or "sos", "stat" and "other" for the rows with no clock time. */
  key: string;
  /** The clock time shown in mono, or null. */
  time: string | null;
  /** The part of the day in her language: "காலை", "இரவு", "தேவைப்படும்போது". */
  label: string;
  items: SlotItem[];
  /** What Play says for this time. */
  say: string;
};

const UNIT = /\s*(mg|mcg|ml|g|%)$/i;

/**
 * Her medicines by the time of day (the same clock times as the reminders in her app: 08:00, 14:00, 20:00,
 * 21:00 at bedtime), then "when needed", "once now" and anything with no fixed time. Pure, and only fixed
 * words in her language (`WORDS`, `say.doseAt`): no AI and no translation service. The medicine names stay
 * as the doctor wrote them.
 */
export function schedule(rx: ShareRx[], lang: LangCode): Slot[] {
  const w = WORDS[lang];
  const slots = new Map<string, Slot>();
  const slot = (key: string, time: string | null, label: string) => {
    let s = slots.get(key);
    if (!s) slots.set(key, (s = { key, time, label, items: [], say: "" }));
    return s;
  };

  for (const r of rx) {
    const times = doseTimes(r);
    const timing = (at: string | null) =>
      r.timing && r.timing !== "any" && !(r.timing === "bedtime" && at === "21:00") ? w[r.timing] : "";
    const item = (at: string | null): SlotItem => ({
      name: [r.name, r.strength].filter(Boolean).join(" "),
      how: [doseWords(r.dose, lang), timing(at)].filter(Boolean).join(", "),
      duration:
        r.durationValue != null && r.durationUnit
          ? w.forDuration(r.durationValue, unitWord(lang, r.durationUnit, r.durationValue))
          : "",
    });
    if (times.length) for (const at of times) slot(at, at, partOfDay(at, lang)).items.push(item(at));
    else if (r.frequency === "SOS") slot("sos", null, w.when_needed).items.push(item(null));
    else if (r.frequency === "STAT") slot("stat", null, w.once_now).items.push(item(null));
    else slot("other", null, t("me.home.fromRx", lang)).items.push(item(null));
  }

  // Clock times first ("08:00" < "21:00"), then the groups with no time, in this order.
  const rank = (s: Slot) => (s.time ? 0 : ["sos", "stat", "other"].indexOf(s.key) + 1);
  return [...slots.values()]
    .sort((a, b) => rank(a) - rank(b) || (a.time ?? "").localeCompare(b.time ?? ""))
    .map((s) => ({ ...s, say: sayText(s, lang) }));
}

/** "1 tablet" with the form word in her language: "1 மாத்திரை". */
function doseWords(dose: string | null, lang: LangCode): string {
  const w = WORDS[lang];
  return dose ? dose.replace(/tablets?/, w.tablet).replace(/capsules?/, w.capsule) : "";
}

/** Morning before noon, afternoon before five, bedtime from nine, else night (as the reminders say it). */
function partOfDay(at: string, lang: LangCode): string {
  const w = WORDS[lang];
  const hour = Number(at.slice(0, 2));
  return hour < 12 ? w.morning : hour < 17 ? w.afternoon : hour >= 21 ? w.bedtime : w.night;
}

/** "The morning dose at 8 o'clock: APIXABAN 2.5 — 1 tablet. PANTOPRAZOLE 40 — 1 tablet, before food." */
function sayText(s: Slot, lang: LangCode): string {
  const w = WORDS[lang];
  const head = s.time
    ? t("say.doseAt", lang, { part: s.label, hour: Number(s.time.slice(0, 2)) % 12 || 12 })
    : `${s.label}:`;
  const lines = s.items.map((i) => {
    const name = i.name.replace(UNIT, "");
    return `${[name, i.how].filter(Boolean).join(" — ")}${w.stop}`;
  });
  return [head, ...lines].join(" ");
}
