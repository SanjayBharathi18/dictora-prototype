import type { LlmRx } from "../schemas/llm.ts";
import type { RxForm, RxFrequency, RxTiming } from "../schemas/note.ts";
import { findDrugs } from "../clinical/match.ts";
import { normalizeNumbers, cleanSpaces } from "./numbers.ts";

const FORM_MAP: [RegExp, RxForm][] = [
  [/\b(tab|tabs|tablet|tablets|goli)\b/i, "tablet"],
  [/\b(cap|caps|capsule|capsules)\b/i, "capsule"],
  [/\b(syp|syrup)\b/i, "syrup"],
  [/\b(susp|suspension)\b/i, "suspension"],
  [/\b(inj|injection)\b/i, "injection"],
  [/\b(drops?)\b/i, "drops"],
  [/\b(oint|ointment)\b/i, "ointment"],
  [/\bcream\b/i, "cream"],
  [/\bgel\b/i, "gel"],
  [/\b(inhaler|puffs?|rotacap)\b/i, "inhaler"],
  [/\bsachets?\b/i, "sachet"],
  [/\b(gargles?|mouthwash)\b/i, "gargle"],
];

export const FORM_WORD_RE =
  /\b(tab|tabs|tablet|tablets|cap|caps|capsule|capsules|syp|syrup|susp|suspension|inj|injection|drops|ointment|oint|cream|gel|inhaler|sachet)\b/i;

const FREQ_MAP: [RegExp, RxFrequency, string | null][] = [
  [
    /\b(sos|prn|when needed|as needed|if needed|if required|when required|zaroorat)\b|\bif (fever|pain)\b/i,
    "SOS",
    null,
  ],
  [/\b(stat|immediately|right now|abhi)\b/i, "STAT", null],
  [/\b(qid|four times)\b/i, "QID", "1-1-1-1"],
  [/\b(tds|tid|thrice|three times|3 times|teen baar|3 baar)\b/i, "TDS", "1-1-1"],
  [/\b(bd|bid|twice|two times|2 times|do baar|2 baar|morning and (night|evening))\b/i, "BD", "1-0-1"],
  [/\bevery 4 ?(hours|hrs|hourly)\b/i, "Q4H", null],
  [/\bevery 6 ?(hours|hrs|hourly)\b/i, "Q6H", null],
  [/\bevery 8 ?(hours|hrs|hourly)\b/i, "Q8H", null],
  [/\b(weekly|once a week)\b/i, "WEEKLY", null],
  [/\b(od|once daily|once a day|daily|once|every morning|ek baar|1 baar|in the morning)\b/i, "OD", "1-0-0"],
  [/\b(hs|at night|bedtime|bed time|night|raat)\b/i, "HS", "0-0-1"],
];

const TIMING_MAP: [RegExp, RxTiming][] = [
  [/\b(empty stomach|khali pet|before breakfast)\b/i, "empty_stomach"],
  [/\b(after food|after meals?|after eating|a\/f|af|pc|khane ke baad)\b/i, "after_food"],
  [/\b(before food|before meals?|b\/f|bf|ac|khane se pehle)\b/i, "before_food"],
  [/\b(with food|with meals?)\b/i, "with_food"],
  [/\b(at night|bedtime|bed time|hs)\b/i, "bedtime"],
];

const ROUTE_MAP: [RegExp, LlmRx["route"]][] = [
  [/\b(im|intramuscular)\b/i, "IM"],
  [/\b(iv|intravenous)\b/i, "IV"],
  [/\b(sc|subcutaneous|s\/c)\b/i, "SC"],
  [/\b(local application|apply|topical)\b/i, "topical"],
  [/\b(sublingual|sl)\b/i, "SL"],
];

export function parseRxLine(clause: string): LlmRx | null {
  const text = normalizeNumbers(clause);
  const drugs = findDrugs(text);
  const formHit = FORM_MAP.find(([re]) => re.test(text));
  const drug = drugs[0];
  if (!drug && !formHit) return null;

  let drugSpoken: string;
  let after: string;
  if (drug) {
    drugSpoken = text.slice(drug.start, drug.end);
    after = text.slice(drug.end);
  } else {
    const m =
      /\b(?:tab|tabs|tablet|tablets|cap|caps|capsule|capsules|syp|syrup|susp|suspension|inj|injection|oint|ointment|cream|gel|inhaler)\.?\s+([A-Za-z][A-Za-z-]+(?:\s+[A-Za-z][A-Za-z-]+)?)/i.exec(
        text,
      );
    if (!m) return null;
    drugSpoken = m[1]!.replace(/\s+(one|once|twice|at|for|after|before)$/i, "");
    after = text.slice(m.index + m[0].length);
  }

  const strengthM =
    /^\s*[-:]?\s*(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)?)(?![\d.])\s*(mg|mcg|g|gm|iu|units|%)?(?![\s-]*(?:tablet|tab|cap|capsule|ml|puff|drop|day|week|month|din|hour|times|-\d))/i.exec(
      after,
    );
  let strength: string | null = null;
  let tail = after;
  if (strengthM) {
    strength = strengthM[1]! + (strengthM[2] ? " " + strengthM[2].toLowerCase().replace("gm", "g") : "");
    tail = after.slice(strengthM[0].length);
  }

  const doseM =
    /\b(\d+(?:\.\d+)?|half|½|one|1\/2)\s*(tablets?|tabs?|capsules?|caps?|ml|puffs?|drops?|sachets?|goli|teaspoons?|tsp)\b/i.exec(
      tail,
    );
  let dose: string | null = null;
  if (doseM) {
    const qty = /half|½|1\/2/i.test(doseM[1]!) ? "½" : doseM[1]!.toLowerCase() === "one" ? "1" : doseM[1]!;
    const unitRaw = doseM[2]!.toLowerCase();
    const unit = /^tab|goli/.test(unitRaw)
      ? "tablet"
      : /^cap/.test(unitRaw)
        ? "capsule"
        : /^puff/.test(unitRaw)
          ? "puffs"
          : /^drop/.test(unitRaw)
            ? "drops"
            : /^sachet/.test(unitRaw)
              ? "sachet"
              : /^(tsp|teaspoon)/.test(unitRaw)
                ? "tsp"
                : "ml";
    dose = `${qty} ${unit}`;
  }

  let frequency: RxFrequency | null = null;
  let pattern: string | null = null;
  const patternM = /\b([0-2½])\s*-\s*([0-2½])\s*-\s*([0-2½])(?:\s*-\s*([0-2½]))?\b/.exec(tail);
  if (patternM) {
    pattern = patternM.slice(1).filter(Boolean).join("-");
    frequency = frequencyFromPattern(pattern);
  }
  if (!frequency) {
    for (const [re, f, p] of FREQ_MAP) {
      if (re.test(tail)) {
        frequency = f;
        pattern = pattern ?? p;
        break;
      }
    }
  }

  let timing: RxTiming | null = null;
  for (const [re, t] of TIMING_MAP) {
    if (re.test(tail)) {
      timing = t;
      break;
    }
  }

  let route: LlmRx["route"] = null;
  for (const [re, r] of ROUTE_MAP) {
    if (re.test(tail)) {
      route = r;
      break;
    }
  }

  const durM =
    /(?:\b(?:for|x)\s*(a|one|\d+(?:\.\d+)?)|\b(\d+(?:\.\d+)?))\s*(days?|d|din|weeks?|wk|hafte|months?|mahine)\b(?!\s*(?:later|baad))/i.exec(
      tail,
    );
  let durationValue: number | null = null;
  let durationUnit: LlmRx["durationUnit"] = null;
  if (durM && !/\bafter\s*$/i.test(tail.slice(0, durM.index))) {
    const raw = durM[1] ?? durM[2]!;
    durationValue = /^(a|one)$/i.test(raw) ? 1 : Number(raw);
    const u = durM[3]!.toLowerCase();
    durationUnit = /^(w|hafte)/.test(u) ? "weeks" : /^(m)/.test(u) ? "months" : "days";
  }

  let instructions: string | null = null;
  const instrM =
    /\b(for (fever|pain|cough|cold|itching|acidity|vomiting|headache)|if (fever|pain)|max(imum)? \d+[^,.;]*)/i.exec(
      tail,
    );
  if (instrM) instructions = cleanSpaces(instrM[0]).replace(/^if /i, "for ");

  let form: RxForm | null = formHit ? formHit[1] : null;
  if (!form && drug && drug.entry.forms.length === 1) form = drug.entry.forms[0]!;
  if (!form && dose) {
    if (/tablet/.test(dose)) form = "tablet";
    else if (/capsule/.test(dose)) form = "capsule";
    else if (/puffs/.test(dose)) form = "inhaler";
    else if (/ml|tsp/.test(dose)) form = "syrup";
  }

  if (strength && drug && !/[a-z%]/i.test(strength)) {
    const n = Number(strength.split("+")[0]);
    if (drug.entry.strengths.includes(n)) strength = `${strength} ${drug.entry.defaultUnit}`;
  }

  return {
    sourceText: cleanSpaces(clause),
    drugSpoken: cleanSpaces(drugSpoken),
    generic: drug ? drug.entry.generic : null,
    brand: drug && drug.isBrand ? drug.matchedName : null,
    form,
    strength,
    dose,
    frequency,
    pattern,
    timing,
    route,
    durationValue,
    durationUnit,
    instructions,
  };
}

export function frequencyFromPattern(pattern: string): RxFrequency {
  const parts = pattern.split("-");
  if (parts.length === 4 && parts.every((p) => p !== "0")) return "QID";
  const nonZero = parts.filter((p) => p !== "0").length;
  if (pattern === "0-0-1") return "HS";
  if (nonZero === 1 && parts[0] !== "0") return "OD";
  if (nonZero === 2) return "BD";
  if (nonZero === 3) return "TDS";
  if (nonZero === 4) return "QID";
  return "OTHER";
}

export function patternFromFrequency(f: RxFrequency | null): string | null {
  switch (f) {
    case "OD":
      return "1-0-0";
    case "BD":
      return "1-0-1";
    case "TDS":
      return "1-1-1";
    case "QID":
      return "1-1-1-1";
    case "HS":
      return "0-0-1";
    default:
      return null;
  }
}
