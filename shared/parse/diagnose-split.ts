import { parseVitals } from "./findings.ts";

/**
 * The Diagnosis tab takes one dictation with both examination findings and the
 * diagnosis ("BP 140 by 90, throat congested. Acute pharyngitis."). The LLM
 * separates them itself; Rules mode uses this sentence-level split instead.
 */
const DX_CUE =
  /^(provisional |final )?(diagnosis|dx|impression)\b|^(rule out|r\/o|differential|ddx?|to exclude)\b|\b\w+(itis|osis|emia|aemia|algia|pathy|oma)\b|\b(infection|syndrome|disease|disorder|urti|lrti|uti|gerd|htn|hypertension|diabetes|t2dm|copd|asthma|apd|fracture|sprain|migraine|dengue|malaria|typhoid)\b/i;

const EXAM_CUE =
  /\b(bp|pulse|temp|spo2|sats?|rr|weight|sugar|throat|tonsils?|exudate|chest|lungs?|air ?entry|crepts?|wheez\w*|heart|s1|s2|murmur|abdomen|tender\w*|soft|liver|spleen|conscious|oriented|pallor|icterus|oedema|edema|nad|clear|congested|enlarged|o\/e|on examination)\b/i;

export function splitFindingsAndDiagnosis(text: string): { findings: string; diagnosis: string } {
  const findings: string[] = [];
  const diagnosis: string[] = [];
  const sentences = text
    .split(/(?<=[;\n]|\.(?!\d))\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const s of sentences) {
    const { vitals } = parseVitals(s);
    const hasVitals = Object.values(vitals).some((v) => v != null);
    if (hasVitals) findings.push(s);
    else if (DX_CUE.test(s)) diagnosis.push(s);
    else if (EXAM_CUE.test(s)) findings.push(s);
    else diagnosis.push(s);
  }
  return { findings: findings.join(" "), diagnosis: diagnosis.join(" ") };
}
