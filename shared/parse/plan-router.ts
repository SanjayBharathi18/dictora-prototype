import type { LlmPlan } from "../schemas/llm.ts";
import { TEST_CATALOG } from "../clinical/formulary.ts";
import { findDrugs } from "../clinical/match.ts";
import { capitalize, cleanSpaces, normalizeNumbers } from "./numbers.ts";
import { FORM_WORD_RE, parseRxLine } from "./rx-line.ts";

export type ClauseKind = "rx" | "investigation" | "nursing" | "advice" | "follow_up" | "referral";

const PREFIXES: [RegExp, ClauseKind][] = [
  [/^\s*(rx|medicine|medicines|prescription)\s*[:-]\s*/i, "rx"],
  [/^\s*(test|tests|investigations?|lab)\s*[:-]\s*/i, "investigation"],
  [/^\s*(nurse|nursing|sister)\s*[:-]\s*/i, "nursing"],
  [/^\s*(advice|advise)\s*[:-]\s*/i, "advice"],
  [/^\s*(follow[- ]?up|review)\s*[:-]\s*/i, "follow_up"],
  [/^\s*(refer|referral)\s*[:-]\s*/i, "referral"],
];

const NURSING_RE =
  /\b(give|administer|start)\b.*\b(inj|injection|nebuli[sz]|drip|fluids?)\b|\binj(ection)?\b.*\b(im|iv|sc|stat)\b|nebuli[sz]|\bdressing\b|\biv fluids?\b|\b(ns|rl|dns)\b.*\bdrip\b|\brecheck\b|\bcheck (bp|sugar|temp|temperature|spo2|grbs)\b|\becg now\b|\bcollect (sample|blood)\b|\boxygen\b/i;
const FOLLOW_RE = /\b(review|follow[- ]?up|come back|revisit|dikhana|dikhaiye|see (me|him|her) after)\b/i;
const REFER_RE = /\b(refer(red)?|consult(ation)? (with|to)|send to)\b/i;
const INVEST_VERB_RE = /\b(get|do|send|advise|advised|test|tests|investigat\w*|check|order)\b/i;

export function splitClauses(text: string): string[] {
  const rough = text
    .split(/(?<=[.;!?\n])\s+|\s+then\s+|\n/i)
    .map((s) => s.replace(/[.;]+$/, "").trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const r of rough) {
    const drugs = findDrugs(r).filter((d) => !NURSING_RE.test(r));
    if (drugs.length < 2) {
      out.push(r);
      continue;
    }
    let last = 0;
    for (let i = 1; i < drugs.length; i++) {
      let cut = drugs[i]!.start;
      const before = r.slice(0, cut);
      const formM = /(\b(?:and\s+)?(?:tab|tablet|cap|capsule|syp|syrup|inj|injection)\.?\s*)$/i.exec(before);
      if (formM) cut -= formM[1]!.length;
      const andM = /(,?\s*\band\b\s*|,\s*)$/i.exec(r.slice(0, cut));
      const piece = r.slice(last, andM ? cut - andM[1]!.length : cut).trim();
      if (piece) out.push(piece);
      last = cut;
    }
    const tail = r.slice(last).trim();
    if (tail) out.push(tail);
  }
  return out;
}

export function classifyClause(clause: string): { kind: ClauseKind; body: string } {
  for (const [re, kind] of PREFIXES) {
    if (re.test(clause)) return { kind, body: clause.replace(re, "") };
  }
  if (REFER_RE.test(clause)) return { kind: "referral", body: clause };
  if (FOLLOW_RE.test(clause)) return { kind: "follow_up", body: clause };
  if (NURSING_RE.test(clause)) return { kind: "nursing", body: clause };
  const hasDrug = findDrugs(clause).length > 0 || FORM_WORD_RE.test(clause);
  const tests = matchTests(clause);
  if (tests.length && (!hasDrug || INVEST_VERB_RE.test(clause)))
    return { kind: "investigation", body: clause };
  if (hasDrug) return { kind: "rx", body: clause };
  return { kind: "advice", body: clause };
}

export function matchTests(
  clause: string,
): { name: string; category: LlmPlan["investigations"][number]["category"]; text: string }[] {
  let rest = clause;
  const out: { name: string; category: LlmPlan["investigations"][number]["category"]; text: string }[] = [];
  for (const t of TEST_CATALOG) {
    const m = rest.match(t.patterns);
    if (!m) continue;
    out.push({ name: t.name, category: t.category, text: m[0] });
    rest = rest.replace(m[0], " ".repeat(m[0].length));
  }
  return out;
}

export function parsePlan(text: string): LlmPlan {
  const plan: LlmPlan = {
    rx: [],
    investigations: [],
    nursing: [],
    advice: [],
    followUp: null,
    referral: null,
  };
  for (const clause of splitClauses(text)) {
    const { kind, body } = classifyClause(clause);
    switch (kind) {
      case "rx": {
        const rx = parseRxLine(body);
        if (rx) plan.rx.push({ ...rx, sourceText: cleanSpaces(clause) });
        else plan.advice.push({ sourceText: clause, text: capitalize(body) });
        break;
      }
      case "investigation": {
        const urgent = /\b(urgent|today|immediately|stat)\b/i.test(body);
        const specifics = /\bfasting\b/i.test(body) ? "Fasting" : /\bpa view\b/i.test(body) ? null : null;
        const tests = matchTests(body);
        if (!tests.length) {
          plan.investigations.push({
            sourceText: clause,
            name: capitalize(body.replace(INVEST_VERB_RE, "")),
            category: "other",
            specifics: null,
            urgency: urgent ? "urgent" : "routine",
          });
        }
        for (const t of tests) {
          plan.investigations.push({
            sourceText: t.text,
            name: t.name,
            category: t.category,
            specifics,
            urgency: urgent ? "urgent" : "routine",
          });
        }
        break;
      }
      case "nursing":
        for (const part of body.split(/\s+and\s+(?=(?:recheck|check|give|nebuli|start|collect|do|apply))/i)) {
          plan.nursing.push(parseNursing(part));
        }
        break;
      case "advice":
        for (const part of body.split(/,\s*|\s+and\s+(?=[a-z]+\s)/i).filter((p) => /[a-z]{3,}/i.test(p))) {
          plan.advice.push({ sourceText: part.trim(), text: capitalize(part) });
        }
        break;
      case "follow_up": {
        const n = normalizeNumbers(body);
        const m = /\b(?:after|in)\s*(\d+)\s*(days?|weeks?|months?|din)\b/i.exec(n);
        const cond = /\b((?:earlier |sooner )?if\b.*)$/i.exec(body);
        plan.followUp = {
          sourceText: clause,
          afterValue: m ? Number(m[1]) : null,
          afterUnit: m ? (/^w/i.test(m[2]!) ? "weeks" : /^m/i.test(m[2]!) ? "months" : "days") : null,
          condition: cond ? capitalize(cond[1]!) : null,
        };
        break;
      }
      case "referral": {
        const m =
          /\b(?:refer(?:red)?|consult(?:ation)?|send)\s*(?:to|with)?\s+(?:the\s+)?([a-z ]+?)(?:\s+(?:department|dept|opd))?(?:\s+for\s+(.*))?$/i.exec(
            body,
          );
        plan.referral = {
          sourceText: clause,
          to: m ? capitalize(m[1]!) : capitalize(body),
          reason: m?.[2] ? capitalize(m[2]) : null,
        };
        break;
      }
    }
  }
  return plan;
}

function parseNursing(text: string): LlmPlan["nursing"][number] {
  const n = normalizeNumbers(text);
  const drug = findDrugs(n)[0];
  const doseM = drug ? /^\s*(\d+(?:\.\d+)?)\s*(mg|mcg|ml|units|iu|g)?/i.exec(n.slice(drug.end)) : null;
  const dose = doseM ? `${doseM[1]} ${doseM[2]?.toLowerCase() ?? drug!.entry.defaultUnit}` : null;
  const route = /\bim\b|intramuscular/i.test(n)
    ? "IM"
    : /\biv\b|intravenous/i.test(n)
      ? "IV"
      : /\bsc\b|subcutaneous/i.test(n)
        ? "SC"
        : null;
  const whenM = /\b(stat|now|immediately|after \d+ (?:minutes?|mins?|hours?))\b/i.exec(n);
  let type: LlmPlan["nursing"][number]["type"] = "other";
  if (/nebuli/i.test(n)) type = "nebulization";
  else if (/\binj|injection\b/i.test(n)) type = "injection";
  else if (/dressing/i.test(n)) type = "dressing";
  else if (/iv fluid|drip|\bns\b|\brl\b|\bdns\b/i.test(n)) type = "iv_fluid";
  else if (/check|recheck/i.test(n)) type = "vitals_check";
  else if (/ecg/i.test(n)) type = "ecg";
  else if (/collect/i.test(n)) type = "sample_collection";
  else if (/oxygen/i.test(n)) type = "oxygen";
  const drugName = drug ? drug.entry.generic : null;
  let details = capitalize(n.replace(/^(please\s+)?(give|administer|start)\s+/i, ""));
  if (type === "injection" && drugName) {
    details = ["Inj.", drugName, dose, route, whenM?.[1]?.toLowerCase()].filter(Boolean).join(" ");
  } else if (type === "nebulization" && drugName) {
    details = `Nebulise with ${drugName}${whenM ? " " + whenM[1]!.toLowerCase() : ""}`;
  }
  return {
    sourceText: cleanSpaces(text),
    type,
    details,
    drug: drugName,
    dose,
    route,
    when: whenM ? whenM[1]!.toLowerCase() : null,
  };
}
