import type { LlmFindings } from "../schemas/llm.ts";
import { capitalize, normalizeNumbers } from "./numbers.ts";

type V = LlmFindings["vitals"];

const VITAL_PATTERNS: { re: RegExp; apply: (m: RegExpMatchArray, v: V) => void }[] = [
  {
    re: /\b(?:bp|b\.p\.|blood pressure)\s*(?:is|of|:)?\s*(\d{2,3})\s*(?:\/|by|over|upon)\s*(\d{2,3})/i,
    apply: (m, v) => {
      v.bpSystolic = Number(m[1]);
      v.bpDiastolic = Number(m[2]);
    },
  },
  {
    re: /\b(\d{2,3})\s*\/\s*(\d{2,3})\s*(?:mm ?hg)?/i,
    apply: (m, v) => {
      if (v.bpSystolic == null) {
        v.bpSystolic = Number(m[1]);
        v.bpDiastolic = Number(m[2]);
      }
    },
  },
  {
    re: /\b(?:pulse(?: rate)?|pr|heart rate|hr)\s*(?:is|of|:)?\s*(\d{2,3})(?:\s*(?:\/min|per minute|bpm))?/i,
    apply: (m, v) => {
      v.pulse = Number(m[1]);
    },
  },
  {
    re: /\b(?:temp(?:erature)?|fever)\s*(?:is|of|:)?\s*(\d{2,3}(?:\.\d)?)\s*(?:°|degrees?|deg)?\s*(f|c|fahrenheit|celsius)?\b/i,
    apply: (m, v) => {
      const n = Number(m[1]);
      v.tempValue = n;
      const unit = (m[2] ?? "").toLowerCase();
      v.tempUnit = unit.startsWith("c") ? "C" : unit.startsWith("f") ? "F" : n >= 50 ? "F" : "C";
    },
  },
  {
    re: /\b(?:spo2|sp o2|spo 2|saturation|sats?|oxygen saturation|o2 sat(?:uration)?)\s*(?:is|of|:)?\s*(\d{2,3})\s*%?/i,
    apply: (m, v) => {
      v.spo2 = Number(m[1]);
    },
  },
  {
    re: /\b(?:rr|resp(?:iratory)? rate)\s*(?:is|of|:)?\s*(\d{1,2})/i,
    apply: (m, v) => {
      v.respRate = Number(m[1]);
    },
  },
  {
    re: /\b(?:weight|wt)\s*(?:is|of|:)?\s*(\d{1,3}(?:\.\d)?)\s*(?:kg|kgs|kilos?)?/i,
    apply: (m, v) => {
      v.weightKg = Number(m[1]);
    },
  },
  {
    re: /\b(?:height|ht)\s*(?:is|of|:)?\s*(\d{2,3})\s*(?:cm)?/i,
    apply: (m, v) => {
      v.heightCm = Number(m[1]);
    },
  },
  {
    re: /\b(rbs|grbs|fbs|ppbs|random sugar|fasting sugar|sugar)\s*(?:is|of|:)?\s*(\d{2,3})/i,
    apply: (m, v) => {
      v.sugarMgDl = Number(m[2]);
      const k = m[1]!.toLowerCase();
      v.sugarType = k.startsWith("f") ? "fasting" : k.startsWith("pp") ? "pp" : "random";
    },
  },
];

const SYSTEM_KEYWORDS: [RegExp, LlmFindings["exam"][number]["system"]][] = [
  [/throat|pharyn|tonsil|uvula|exudate/i, "Throat"],
  [/\b(ear|nose|sinus|tympanic|ent)\b/i, "ENT"],
  [/chest|lung|air ?entry|crepts?|crepitation|wheez|rhonchi|breath sounds|\bres(p|piratory)\b/i, "Chest"],
  [/heart|s1|s2|murmur|cvs|cardiac/i, "CVS"],
  [/abdom|tender|liver|spleen|bowel|soft|guarding|epigastr|iliac/i, "Abdomen"],
  [/cns|conscious|oriented|reflex|power|tone|neuro|gcs/i, "CNS"],
  [/skin|rash|lesion|pallor|icterus|jaundice|cyanosis|clubbing|oedema|edema|lymph/i, "General"],
  [/joint|knee|back|spine|swelling|movement/i, "Musculoskeletal"],
  [/eye|conjunctiv|pupil/i, "Eye"],
];

export function emptyLlmVitals(): V {
  return {
    bpSystolic: null,
    bpDiastolic: null,
    pulse: null,
    tempValue: null,
    tempUnit: null,
    spo2: null,
    respRate: null,
    weightKg: null,
    heightCm: null,
    sugarMgDl: null,
    sugarType: null,
  };
}

export function parseVitals(text: string): { vitals: V; rest: string } {
  let rest = normalizeNumbers(text);
  const vitals = emptyLlmVitals();
  for (const p of VITAL_PATTERNS) {
    const m = rest.match(p.re);
    if (!m) continue;
    p.apply(m, vitals);
    rest = rest.replace(m[0], " ");
  }
  return { vitals, rest };
}

export function parseFindings(text: string): LlmFindings {
  const { vitals, rest } = parseVitals(text);
  const exam: LlmFindings["exam"] = [];
  const notes: string[] = [];
  const clauses = rest
    .split(/[,.;\n]|\band\b(?=\s+(?:throat|chest|tonsil|abdomen|heart|cvs|cns|ear|nose|skin|no)\b)/i)
    .map((c) => c.replace(/\s+/g, " ").trim())
    .filter((c) => c && /[a-z]{3,}/i.test(c) && !/^(regular|on room air|room air)$/i.test(c));
  for (const c of clauses) {
    if (/^(regular|irregular)\b/i.test(c)) {
      exam.push({ sourceText: c, system: "General", finding: `Pulse ${c.toLowerCase()}` });
      continue;
    }
    const sys = SYSTEM_KEYWORDS.find(([re]) => re.test(c))?.[1];
    if (sys) exam.push({ sourceText: c, system: sys, finding: examText(c) });
    else notes.push(capitalize(c));
  }
  return { vitals, exam, notes: notes.length ? notes.join("; ") : null };
}

function examText(c: string): string {
  const t = capitalize(c)
    .replace(/\bnad\b/i, "No abnormality detected")
    .replace(/^Chest clear$/i, "Clear")
    .replace(/^Chest (is )?clear$/i, "Clear");
  return t;
}
