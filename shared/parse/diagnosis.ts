import type { LlmDiagnosis } from "../schemas/llm.ts";
import { capitalize } from "./numbers.ts";

const ABBREVIATIONS: [RegExp, string][] = [
  [/\burti\b/i, "Upper respiratory tract infection (URTI)"],
  [/\blrti\b/i, "Lower respiratory tract infection (LRTI)"],
  [/\bage\b/i, "Acute gastroenteritis (AGE)"],
  [/\bhtn\b/i, "Hypertension (HTN)"],
  [/\bt2dm\b|\btype 2 dm\b/i, "Type 2 diabetes mellitus (T2DM)"],
  [/\buti\b/i, "Urinary tract infection (UTI)"],
  [/\bgerd\b/i, "Gastro-oesophageal reflux disease (GERD)"],
  [/\bcopd\b/i, "Chronic obstructive pulmonary disease (COPD)"],
  [/\bapd\b/i, "Acid peptic disease (APD)"],
  [/strep throat/i, "Streptococcal pharyngitis"],
];

export function parseDiagnosis(text: string): LlmDiagnosis {
  const items: LlmDiagnosis["items"] = [];
  const sentences = text
    .split(/[.;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const s of sentences) {
    let body = s.replace(/^(provisional |final )?(diagnosis|dx|impression)\s*(is|:)?\s*/i, "");
    let kind: LlmDiagnosis["items"][number]["kind"] = "provisional";
    if (/^(rule out|r\/o|ro|to exclude|exclude)\b/i.test(body)) {
      kind = "rule_out";
      body = body.replace(/^(rule out|r\/o|ro|to exclude|exclude)\s*/i, "");
    } else if (/^(differential|dd|ddx)\b/i.test(body)) {
      kind = "differential";
      body = body.replace(/^(differential( diagnosis)?|dd|ddx)\s*(is|:)?\s*/i, "");
    } else if (/\b(confirmed|final)\b/i.test(s)) {
      kind = "final";
      body = body.replace(/\b(confirmed|final)\b/gi, "").trim();
    }
    if (!body) continue;
    const parts = kind === "provisional" ? body.split(/\s+or\s+/i) : [body];
    parts.forEach((p, i) => {
      items.push({
        sourceText: s,
        text: expand(p),
        kind: parts.length > 1 && i > 0 ? "differential" : kind,
      });
    });
  }
  return { items };
}

function expand(text: string): string {
  const t = text.trim();
  for (const [re, full] of ABBREVIATIONS) {
    if (re.test(t) && t.replace(re, "").trim().length < 3) return full;
  }
  return capitalize(t);
}
