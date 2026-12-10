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

// BUG-004 / BUG-112: the three times of day, in Hindi and English, with the meals that mark them.
const AM = "subah|subha|subeh|morning|breakfast|nashta|nashte|naashta|naashte";
const NOON = "dopahar|dupahar|dophar|dopehar|afternoon|lunch";
const PM = "shaam|sham|raat|sone se pehle|evening|night|bedtime|bed time|dinner|supper";
const allSaid = (...slots: string[]) =>
  new RegExp(`^${slots.map((w) => `(?=.*\\b(${w})\\b)`).join("")}`, "i");

const FREQ_MAP: [RegExp, RxFrequency, string | null][] = [
  [
    /\b(sos|prn|when needed|as needed|if needed|if required|when required|zaroorat)\b|\bif (fever|pain)\b/i,
    "SOS",
    null,
  ],
  [/\b(stat|immediately|right now|abhi(?!\s+se\b))\b/i, "STAT", null],
  // BUG-004: normalizeNumbers has already turned "four" and "chaar" into "4".
  [/\b(4|four|chaar) (times|baar)\b|\bqid\b/i, "QID", "1-1-1-1"],
  [/\b(tds|tid|thrice|three times|3 times|teen baar|3 baar)\b/i, "TDS", "1-1-1"],
  [/\b(bd|bid|twice|two times|2 times|do baar|2 baar|morning and (night|evening))\b/i, "BD", "1-0-1"],
  [/\bevery 4 ?(hours|hrs|hourly)\b/i, "Q4H", null],
  [/\bevery 6 ?(hours|hrs|hourly)\b/i, "Q6H", null],
  [/\bevery 8 ?(hours|hrs|hourly)\b/i, "Q8H", null],
  // BUG-004: before "ek baar" (OD).
  [/\b(weekly|once a week|haft[ae] (mein|me|main) (ek|1) baar)\b/i, "WEEKLY", null],
  // BUG-004: times of day, before the generic OD row. Two times of day in any order are read
  // first, so "subah aur raat" and "after breakfast and dinner" are never read as once a day.
  [allSaid(AM, NOON, PM), "TDS", "1-1-1"],
  [allSaid(AM, PM), "BD", "1-0-1"],
  [allSaid(AM, NOON), "BD", "1-1-0"],
  [allSaid(NOON, PM), "BD", "0-1-1"],
  [/\b(subah|subha|subeh)\b/i, "OD", "1-0-0"],
  [/\b(dopahar|dupahar|dophar|dopehar)\b/i, "OD", "0-1-0"],
  [/\b(shaam|sham)\b/i, "OD", "0-0-1"],
  [/\b(raat|sone se pehle)\b/i, "HS", "0-0-1"],
  // BUG-112: one meal named is one dose at that time.
  [/\b(breakfast|nashta|nashte|naashta|naashte)\b/i, "OD", "1-0-0"],
  [/\blunch\b/i, "OD", "0-1-0"],
  [/\b(dinner|supper)\b/i, "OD", "0-0-1"],
  // BUG-106: once a day at night is a night dose, never "in the morning".
  [
    /\b(od|once daily|once a day|daily|once|ek baar|1 baar)\b.*\b(at night|night|bedtime|bed time|raat)\b|\b(at night|night|bedtime|bed time|raat)\b.*\b(od|once daily|once a day|daily|once|ek baar|1 baar)\b/i,
    "HS",
    "0-0-1",
  ],
  // "Daily" says how often, not when, so no pattern. "Har 5 din mein 1" is not daily.
  [/\b(roz|rozana|har din)\b|(?<![2-9]\s*|\d\d\s*)\b(din|day) (mein|me|main) (ek|1)\b/i, "OD", null],
  [/\b(od|once daily|once a day|daily|once|every morning|ek baar|1 baar|in the morning)\b/i, "OD", "1-0-0"],
  [/\b(hs|at night|bedtime|bed time|night|raat)\b/i, "HS", "0-0-1"],
];

const TIMING_MAP: [RegExp, RxTiming][] = [
  [
    /\b(empty stomach|khali pet|before breakfast|(nashta|nashte|naashta|naashte) se pehle)\b/i,
    "empty_stomach",
  ],
  // BUG-112: after or before a named meal is after or before food.
  [
    /\b(after food|after meals?|after eating|after (breakfast|lunch|dinner|supper)|a\/f|af|pc|(khane|khana|nashta|nashte|naashta|naashte|lunch|dinner) ke baad)\b/i,
    "after_food",
  ],
  [
    /\b(before food|before meals?|before (lunch|dinner|supper)|b\/f|bf|ac|(khane|khana|lunch|dinner) se pehle)\b/i,
    "before_food",
  ],
  [/\b(with food|with meals?)\b/i, "with_food"],
  [/\b(at night|bedtime|bed time|hs|sone se pehle)\b/i, "bedtime"],
];

// BUG-005: "N din mein", "a day" and "per day" say how often, not how long.
const PER_DAY = /\b\d+\s*(din|day|haft[ae]|week)\s*(mein|me|main)\b|\b(a|per)\s+day\b/gi;
const DURATION =
  /(?:\b(?:for|x)\s*(a|one|\d+(?:\.\d+)?)|\b(\d+(?:\.\d+)?))\s*(days?|d|din|weeks?|wk|hafte|hafta|months?|mahine|mahina)\b(?!\s*(?:later|baad))/gi;
// BUG-005: a number followed by a dose, time or count word is not a strength ("10 din" is not),
// but one before "din mein" is ("10 mg, N times a day"). Word ends keep "weekly" and "minimum"
// out, keep "1 goli" from being read as "1 g", and keep "60K" from being read as 60.
const STRENGTH =
  /^\s*[-:]?\s*(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)?)(?![\d.])\s*((?:mg|mcg|gm|grams?|g|iu|units)(?![a-z])|%)?(?![a-z])(?![\s-]*(?:(?:tab(?:let)?s?|cap(?:sule)?s?|ml|puffs?|drops?|goli|sachets?|tsp|teaspoons?|days?|weeks?|months?|hours?|min(?:s|utes?)?|lit(?:re|er)s?|times|baar|mahin[ae]|(?:din|haft[ae])(?!\s*(?:mein|me|main)\b))\b|-\d))/i;
const DOSE =
  /(?<![\d.])(\d+½|\d+(?:\.\d+)?|half|½|one|1\/2)\s*(tablets?|tabs?|capsules?|caps?|ml|puffs?|drops?|sachets?|goli|teaspoons?|tsp)\b/i;
// BUG-102: "1 and a half tablet" is 1½, not ½; Hindi dedh (1½), dhai (2½), aadha/aadhi (½).
const FRACTION_WORDS: [RegExp, string][] = [
  [/\b(\d+) and a half\b/gi, "$1½"],
  [/\b(dedh|derh)\b/gi, "1½"],
  [/\b(dhai|dhaai|adhai)\b/gi, "2½"],
  [/\b(aadha|aadhi|adha|adhi)\b/gi, "½"],
];
// BUG-108: "every 5 days" is no daily frequency.
const INTERVAL =
  /\b(?:har|every)\s+(\d+)\s*(?:din|days?)\b|\b(\d+)\s*(?:din|days?)\s*(?:mein|me|main)\s*(?:ek|1)\s*baar\b|\b(alternate days?|din chhod ?ke)\b/i;

const ROUTE_MAP: [RegExp, LlmRx["route"]][] = [
  [/\b(im|intramuscular)\b/i, "IM"],
  [/\b(iv|intravenous)\b/i, "IV"],
  [/\b(sc|subcutaneous|s\/c)\b/i, "SC"],
  [/\b(local application|apply|topical)\b/i, "topical"],
  [/\b(sublingual|sl)\b/i, "SL"],
];

// BUG-006: words that are never part of a spoken drug name, so "all tablets", "ice cream",
// "cap in the sun" and "walk 30 minutes" do not become medicines.
const NOT_NAME = new RegExp(
  `^(${[
    "a|an|the|all|any|some|same|other|others|this|that|these|those|your|my|his|her|their|no|more|less|than",
    "each|every|both|either",
    "only|max|maximum|total|upto|old|previous|current|regular|usual",
    "in|on|at|of|for|to|with|without|and|or|after|before|by|from|per|as|if|then|also|via",
    "aur|ya|ko|se|ke|ki|ka|mein|me|main|tak|bhi|wala|wali|band|karo|lo|lena|do",
    "take|give|start|continue|stop|avoid|apply|use|wear|keep|bring|increase|reduce|repeat|change|drink|eat",
    "once|twice|thrice|daily|weekly|od|bd|bid|tds|tid|qid|hs|sos|prn|stat|locally|local",
    "subah|subha|subeh|dopahar|dupahar|dophar|dopehar|shaam|sham|raat|roz|rozana|har|khali|khane|sone|abhi",
    "morning|afternoon|evening|night|bedtime|empty|breakfast|lunch|dinner|supper|nashta|nashte|naashta|naashte",
    "ice|fresh|cold|hot|warm|walk|walking|steps|water|fluids|salt|sugar|diet|exercise|sleep|rest",
    "egg|eggs|fruit|fruits|milk|tea|coffee|meal|meals|physiotherapy|physio",
    "bp|thyroid|pain|cough|fever|gas|acidity",
  ].join("|")})$`,
  "i",
);
const SITE_WORD = /^(eye|eyes|ear|ears|nasal|nose)$/i;
const LEAD_VERB = /^(take|give|start|continue)$/i;
// What may follow a bare strength ("Rosuvas 10 raat ko"): a number, a dosing word or nothing.
// "Physiotherapy 10 sessions" is not a strength.
const DOSING_START =
  /^(\d|$|(od|bd|bid|tds|tid|qid|hs|sos|prn|stat|once|twice|thrice|daily|weekly|at|after|before|with|for|x|in|every|when|if|subah|subha|subeh|dopahar|dupahar|dophar|dopehar|shaam|sham|raat|roz|rozana|har|din|haft[ae]|khali|khane|sone|zaroorat|empty|morning|night|evening|bedtime|breakfast|lunch|dinner|supper|nashta|nashte|naashta|naashte)\b)/i;

type SpokenDrug = { name: string; start: number; end: number };

/**
 * BUG-006: a medicine the formulary does not know, as the doctor said it. `start` is where the
 * drug phrase begins (with its form word or verb); `end` is where its strength would follow.
 * Null when nothing in the text looks like a drug name.
 */
export function unlistedDrug(text: string): SpokenDrug | null {
  const words = [...text.matchAll(/\S+/g)].map((m) => {
    const w = m[0].replace(/[.,;:!?]+$/, "");
    return { w, start: m.index, end: m.index + w.length };
  });
  const isName = (i: number, first = false) => {
    const w = words[i]?.w ?? "";
    const shape = first ? /^[a-z][a-z-]+$/i : /^[a-z][a-z0-9-]*$/i;
    return shape.test(w) && !NOT_NAME.test(w) && !FORM_WORD_RE.test(w);
  };
  const phrase = (from: number, to: number, start = words[from]!.start): SpokenDrug => ({
    name: words
      .slice(from, to + 1)
      .map((x) => x.w)
      .join(" "),
    start,
    end: words[to]!.end,
  });
  const forms = words.flatMap((x, i) => (FORM_WORD_RE.test(x.w) ? [i] : []));
  // "Tab Vitamin D3 60000": up to 3 name words after a form word.
  for (const f of forms) {
    if (!isName(f + 1, true)) continue;
    let to = f + 1;
    while (to < f + 3 && isName(to + 1)) to++;
    return phrase(f + 1, to, words[f]!.start);
  }
  // "Moxifloxacin eye drops 4 times a day", "Neurobion Forte 1 tab OD": up to 3 name words before
  // a form word (an eye/ear/nose word or a count may sit between), with dosing after.
  for (const f of forms) {
    const between = words[f - 1]?.w ?? "";
    const count = /^\d/.test(between);
    const last = f - 1 - (count || SITE_WORD.test(between) ? 1 : 0);
    let from = last;
    while (from > last - 2 && isName(from - 1)) from--;
    if (!isName(last) || !isName(from, true)) continue;
    // With a count, the name stops before it, so "1 tab" is still read as the dose.
    if (count) return phrase(from, last);
    if (hasDosing(text.slice(words[f]!.end))) return phrase(from, f);
  }
  // "Vitamin D 60000 hafte mein ek baar": up to 3 name words, then a strength in mg, mcg, IU or
  // units, or a bare number with dosing after it. Grams and percent are diet advice ("salt 5 g").
  const s = LEAD_VERB.test(words[0]?.w ?? "") ? 1 : 0;
  if (!isName(s, true)) return null;
  let to = s;
  while (to < s + 2 && isName(to + 1)) to++;
  const rest = text.slice(words[to]!.end);
  const m = STRENGTH.exec(rest);
  if (!m || /^(g|gm|grams?|%)$/i.test(m[2] ?? "")) return null;
  const next = rest.slice(m[0].length);
  if (!m[2] && !(DOSING_START.test(next.replace(/^[\s,;:.-]+/, "")) && hasDosing(next))) return null;
  return phrase(s, to, 0);
}

/** Does the text say how much, how often, when or how long? */
function hasDosing(text: string): boolean {
  return (
    DOSE.test(text) ||
    /\b[0-2½]\s*-\s*[0-2½]\s*-\s*[0-2½]\b/.test(text) ||
    FREQ_MAP.some(([re]) => re.test(text)) ||
    TIMING_MAP.some(([re]) => re.test(text)) ||
    [...text.replace(PER_DAY, (m) => " ".repeat(m.length)).matchAll(DURATION)].length > 0
  );
}

export function parseRxLine(clause: string): LlmRx | null {
  const text = FRACTION_WORDS.reduce((t, [re, to]) => t.replace(re, to), normalizeNumbers(clause));
  const drugs = findDrugs(text);
  const formHit = FORM_MAP.find(([re]) => re.test(text));
  const drug = drugs[0];
  // BUG-006: with no formulary hit, read the name as spoken; the not-in-formulary flag follows.
  const spoken = drug ? { name: text.slice(drug.start, drug.end), end: drug.end } : unlistedDrug(text);
  if (!spoken) return null;
  const drugSpoken = spoken.name;
  const after = text.slice(spoken.end);

  const strengthM = STRENGTH.exec(after);
  let strength: string | null = null;
  let tail = after;
  if (strengthM) {
    strength =
      strengthM[1]! + (strengthM[2] ? " " + strengthM[2].toLowerCase().replace(/^(gm|grams?)$/, "g") : "");
    tail = after.slice(strengthM[0].length);
  }

  const doseM = DOSE.exec(tail);
  let dose: string | null = null;
  if (doseM) {
    const raw = doseM[1]!;
    const qty = /^\d+½$/.test(raw)
      ? raw
      : /half|½|1\/2/i.test(raw)
        ? "½"
        : raw.toLowerCase() === "one"
          ? "1"
          : raw;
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
  const interval = INTERVAL.exec(tail);
  if (!frequency && interval) {
    const every = Number(interval[1] ?? interval[2] ?? 2);
    if (every >= 2) frequency = "OTHER"; // the interval goes in the instructions below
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

  // BUG-005: mask "N din mein" / "a day" first; then the last duration in the clause wins.
  const durText = tail.replace(PER_DAY, (m) => " ".repeat(m.length));
  let durM: RegExpMatchArray | null = null;
  for (const m of durText.matchAll(DURATION)) {
    if (!/\bafter\s*$/i.test(durText.slice(0, m.index))) durM = m;
  }
  let durationValue: number | null = null;
  let durationUnit: LlmRx["durationUnit"] = null;
  if (durM) {
    const raw = durM[1] ?? durM[2]!;
    durationValue = /^(a|one)$/i.test(raw) ? 1 : Number(raw);
    const u = durM[3]!.toLowerCase();
    durationUnit = /^(w|haft)/.test(u) ? "weeks" : /^(m)/.test(u) ? "months" : "days";
  }

  let instructions: string | null = null;
  const instrM =
    /\b(for (fever|pain|cough|cold|itching|acidity|vomiting|headache)|if (fever|pain)|max(imum)? \d+[^,.;]*)/i.exec(
      tail,
    );
  if (instrM) instructions = cleanSpaces(instrM[0]).replace(/^if /i, "for ");
  if (frequency === "OTHER" && interval) {
    const every = Number(interval[1] ?? interval[2] ?? 2);
    const said = every === 2 && interval[3] ? "on alternate days" : `once every ${every} days`;
    instructions = instructions ? `${said}, ${instructions}` : said;
  }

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
