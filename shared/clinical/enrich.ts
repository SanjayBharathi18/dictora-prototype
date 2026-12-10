import type { LlmRx } from "../schemas/llm.ts";
import type { Flag, RxItem } from "../schemas/note.ts";
import { FORMULARY_BY_ID } from "./formulary.ts";
import { bestFuzzy, matchDrugName, soundAlikeOf } from "./match.ts";
import { allergyHit, allergyMessage } from "./allergy.ts";
import { frequencyFromPattern, patternFromFrequency } from "../parse/rx-line.ts";

export type PatientContext = {
  allergies: string[];
  /** Allergies said in today's conversation (`note.mentioned.allergies`), BUG-069. */
  mentionedAllergies?: string[];
};

const drugKey = (rx: Pick<RxItem, "formularyId" | "drugSpoken">) =>
  rx.formularyId ?? rx.drugSpoken.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** The key of a non-allergy flag on this row: an override for it stops applying if the drug changes. */
export function rxFlagKey(
  kind: Flag["kind"],
  field: string | null,
  rx: Pick<RxItem, "formularyId" | "drugSpoken">,
): string {
  return `${kind}:${field ?? ""}:${drugKey(rx)}`;
}

const TOPICAL = new Set(["cream", "ointment", "gel", "drops", "gargle"]);
const TEEN_TY = new Set([13, 14, 15, 16, 17, 18, 19, 30, 40, 50, 60, 70, 80, 90]);

export function normalizeRx(raw: LlmRx): Omit<
  RxItem,
  "id" | "provenance" | "flags" | "readBack" | "overrides"
> & {
  formularyId: string | null;
} {
  const hit = matchDrugName(raw.brand ?? raw.generic ?? raw.drugSpoken) ?? matchDrugName(raw.drugSpoken);
  const entry = hit?.entry ?? null;
  let strength = raw.strength;
  if (
    strength &&
    entry &&
    /^\d+(\.\d+)?$/.test(strength.trim()) &&
    entry.strengths.includes(Number(strength))
  ) {
    strength = `${strength.trim()} ${entry.defaultUnit}`;
  }
  let frequency = raw.frequency;
  let pattern = raw.pattern;
  if (pattern && !frequency) frequency = frequencyFromPattern(pattern);
  if (frequency && !pattern) pattern = patternFromFrequency(frequency);
  let form = raw.form;
  if (!form && entry && entry.forms.length === 1) form = entry.forms[0]!;
  let route = raw.route;
  if (!route && form) {
    if (["tablet", "capsule", "syrup", "suspension", "sachet"].includes(form)) route = "oral";
    else if (form === "inhaler") route = "inhalation";
    else if (TOPICAL.has(form) && form !== "drops") route = "topical";
  }
  let timing = raw.timing;
  if (!timing && frequency === "HS") timing = "bedtime";
  return {
    sourceText: raw.sourceText,
    drugSpoken: raw.drugSpoken,
    generic: entry?.generic ?? raw.generic,
    brand: raw.brand ?? (hit?.isBrand ? raw.drugSpoken : null),
    formularyId: entry?.id ?? null,
    form,
    strength,
    dose: raw.dose,
    frequency,
    pattern,
    timing,
    route,
    durationValue: raw.durationValue,
    durationUnit: raw.durationUnit,
    instructions: raw.instructions,
  };
}

export function requiredFields(
  rx: Pick<RxItem, "frequency" | "form">,
): ("dose" | "frequency" | "duration")[] {
  if (rx.frequency === "SOS" || rx.frequency === "STAT") return ["dose", "frequency"];
  if (rx.form && TOPICAL.has(rx.form)) return ["frequency", "duration"];
  return ["dose", "frequency", "duration"];
}

export function computeRxFlags(rx: RxItem, patient: PatientContext, allRx: RxItem[]): Flag[] {
  const flags: Flag[] = [];
  const name = rx.generic ?? rx.drugSpoken;
  const entry = rx.formularyId ? FORMULARY_BY_ID.get(rx.formularyId) : null;
  // Every row is checked, in the hospital list or not (BUG-068), against recorded allergies and the
  // ones mentioned today (BUG-069).
  const hit = allergyHit(
    { generic: rx.generic, drugSpoken: rx.drugSpoken, drugClass: entry?.drugClass ?? null },
    { recorded: patient.allergies, mentioned: patient.mentionedAllergies ?? [] },
  );
  if (hit) {
    flags.push({
      kind: "allergy",
      field: "drug",
      severity: "red",
      message: allergyMessage(hit, name),
      options: [],
      key: `allergy:${hit.allergen.toLowerCase()}:${drugKey(rx)}`,
    });
  }
  for (const f of requiredFields(rx)) {
    const missing = f === "dose" ? !rx.dose : f === "frequency" ? !rx.frequency : rx.durationValue == null;
    if (missing) {
      flags.push({
        kind: "missing_field",
        field: f,
        severity: "amber",
        message: `${f === "dose" ? "Dose" : f === "frequency" ? "Frequency" : "Duration"} not mentioned`,
        options: [],
      });
    }
  }
  if (!entry) {
    const guess = bestFuzzy(rx.drugSpoken);
    flags.push({
      kind: "not_in_formulary",
      field: "drug",
      severity: "amber",
      // It blocks confirm (BUG-073). The blocking list shows "<name>: <message>", so no colon here.
      message: "Not in our list — confirm the name or keep as said",
      options: guess && guess.score >= 0.8 ? [guess.entry.generic] : [],
    });
  } else {
    const alike = soundAlikeOf(entry.generic);
    if (alike.length) {
      flags.push({
        kind: "sound_alike",
        field: "drug",
        severity: "amber",
        message: `Sounds like ${alike.join(" / ")} — confirm`,
        options: [entry.generic, ...alike],
      });
    }
    if (rx.strength) {
      const n = Number(rx.strength.split(/[\s+]/)[0]);
      if (entry.strengths.length && Number.isFinite(n) && !entry.strengths.includes(n)) {
        flags.push({
          kind: "low_confidence",
          field: "strength",
          severity: "amber",
          message: "Unusual strength — check",
          options: [],
        });
      }
    }
    const dup = allRx.find((o) => o.id !== rx.id && o.formularyId === rx.formularyId);
    if (dup)
      flags.push({
        kind: "duplicate",
        field: "drug",
        severity: "amber",
        message: "Same medicine appears twice",
        options: [],
      });
  }
  for (const f of flags) f.key ??= rxFlagKey(f.kind, f.field, rx);
  // An override silences only the exact flag it was given for (BUG-070). Old overrides without a
  // value still silence amber flags, but never an allergy.
  return flags.filter(
    (f) =>
      !rx.overrides.some(
        (o) =>
          o.kind === f.kind &&
          o.field === f.field &&
          (o.value === f.key || (o.value == null && f.kind !== "allergy")),
      ),
  );
}

export function isTeenTy(value: string | null): boolean {
  if (!value) return false;
  const n = Number(value.split(/\s/)[0]);
  return TEEN_TY.has(n);
}
