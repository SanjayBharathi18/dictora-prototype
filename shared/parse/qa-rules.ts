import type { LlmQa } from "../schemas/llm.ts";
import { findDrugs } from "../clinical/match.ts";
import { cleanSpaces } from "./numbers.ts";
import { anyScriptWord } from "./words.ts";

export type TranscriptLine = {
  speaker: "doctor" | "patient" | "unknown";
  lang: string;
  text: string;
  /** English meaning from the speech service, when the line was not spoken in English. */
  english?: string;
};

/*
 * Without the speech service there are no [English: …] lines and often no "?" (the browser mic adds
 * none), so a question is also found by its words: English and romanised openers at the start, and
 * Indian-language question words anywhere, as Hindi puts "kab" mid-sentence (BUG-009).
 * "koi nahi" ("none") is an answer, not a question.
 */
const QUESTION_MARK = /[?？]\s*$/;
const QUESTION_START =
  /^(?:(?:and|so|ok|okay|achha|accha|haan|ji)\s+)?(since|how|what|when|where|which|why|any|do you|did you|are you|is there|is it|have you|has it|does it|can you|enu|yenu|eppo|enna|ela|emi|ki|kobe|kay|kadhi)\b/i;
const QUESTION_WORD = anyScriptWord(
  [
    "kab|kya|kaise|kaisa|kaisi|kitne|kitna|kitni|kahan|kahaan|kaun|kyun|kyon|koi(?!\\s+(?:bhi\\s+)?nahi)",
    "क्या|कब|कैसे|कैसा|कैसी|कितने|कितना|कितनी|कहाँ|कहां|कौन|क्यों|कोई(?!\\s+(?:भी\\s+)?नहीं)",
    "ಏನು|ಯಾವಾಗ|ಎಷ್ಟು|ಹೇಗೆ|ಎಲ್ಲಿ|என்ன|எப்போது|எவ்வளவு|எப்படி|எங்கே",
    "ఏమి|ఎప్పుడు|ఎంత|ఎలా|ఎక్కడ|কী|কি|কখন|কত|কেমন|কোথায়|काय|कधी|किती|कसे|कसा|कशी|कुठे",
  ].join("|"),
);
const asks = (text: string) =>
  QUESTION_MARK.test(text) || QUESTION_START.test(text) || QUESTION_WORD.test(text);

/* What the patient said about themselves (BUG-010): the first complaint, medicines, long-term
 * conditions. A clause with a "no"/"nahi" in it is left out: "khansi nahi hai" is not a cough. */
const SYMPTOM = anyScriptWord(
  [
    "fever|feverish|cough|coughing|cold|pain|pains|painful|ache|aches|headache|stomach ?ache|hurts?|hurting",
    "vomiting|vomit|vomits|nausea|loose motions?|diarrh(?:o)?ea|constipation|breathless(?:ness)?|breathing",
    "sore throat|throat|burning|itching|itch|rash|swelling|giddiness|dizziness|dizzy|weakness|tired(?:ness)?",
    "fatigue|bleeding|chills|sneezing|runny nose|palpitations?|acidity",
    "bukhar|bukhaar|khansi|khaansi|khasi|zukam|jukam|sardi|dard|ulti|dast|kabz|saans|chakkar|kamzori",
    "khujli|jalan|sujan|thakan|बुखार|खांसी|खाँसी|जुकाम|ज़ुकाम|सर्दी|दर्द|उल्टी|दस्त|कब्ज़|कब्ज|सांस|साँस",
    "चक्कर|कमज़ोरी|कमजोरी|खुजली|जलन|सूजन|थकान",
  ].join("|"),
);
const NEGATION = anyScriptWord("no|not|never|none|nothing|don't|dont|doesn't|didn't|nahi|nahin|nai|नहीं|नही");
const CHRONIC: [RegExp, string][] = [
  [anyScriptWord("diabetes|diabetic|sugar|शुगर|मधुमेह|डायबिटीज"), "diabetes"],
  [anyScriptWord("hypertension|high bp|high blood pressure|bp ki|बीपी की"), "hypertension"],
  [anyScriptWord("thyroid|थायराइड"), "thyroid disorder"],
  [anyScriptWord("asthma|dama|दमा"), "asthma"],
];
/** Words that sit before "allergy" but name no allergen: "koi allergy nahi" (BUG-121). */
const NOT_ALLERGEN =
  /^(koi|kuch|kisi|any|no|some|the|a|an|is|i|me|my|mujhe|muje|meko|mujhko|ko|hai|have|has|ki|ka|ke|food)$/i;

const clauses = (text: string) =>
  text
    .split(/[,.;!?।]+|\s+(?:and|but|aur|lekin|magar)\s+|\s+(?:और|लेकिन|मगर)\s+/iu)
    .map((c) => c.trim())
    .filter(Boolean);
const positive = (text: string) => clauses(text).filter((c) => !NEGATION.test(c));

/** "I have had fever for three days" → "Fever for three days". */
function tidyComplaint(clause: string): string {
  const t = clause
    .replace(/^(?:doctor(?: sahab| saab)?|sir|madam|ji)\b[\s,]*/i, "")
    .replace(
      /^(?:i\s+(?:have|am|'ve|'m)(?:\s+(?:had|been|having|got|getting))*|i've(?:\s+(?:had|been|got))*|i got|there is|there's|my|mujhe|mujhko|muje|meko)\s+/i,
      "",
    )
    .replace(/^(?:मुझे|मुझको|मेरे को)\s+/u, "")
    .trim();
  const short = t.length > 120 ? t.slice(0, 120).replace(/\s+\S*$/, "") : t;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

/** Parses `speaker (lang): text` lines; a following `[English: …]` line attaches to the line above. */
export function parseTranscriptLines(text: string): TranscriptLine[] {
  const out: TranscriptLine[] = [];
  for (const raw of text.split(/\n+/)) {
    const l = raw.trim();
    if (!l) continue;
    const en = /^\[English:\s*(.*)\]$/i.exec(l);
    const prev = out.at(-1);
    if (en && prev) {
      prev.english = en[1]!.trim();
      continue;
    }
    out.push(parseLine(l));
  }
  return out;
}

function parseLine(l: string): TranscriptLine {
  const m = /^(doctor|dr|patient|pt|unknown)\s*(?:\(([a-z]{2}-[A-Z]{2})\))?\s*:\s*(.*)$/i.exec(l);
  if (!m) return { speaker: "unknown", lang: "hi-IN", text: l };
  const sp = m[1]!.toLowerCase();
  return {
    speaker: sp.startsWith("d") ? "doctor" : sp.startsWith("p") ? "patient" : "unknown",
    lang: m[2] ?? "hi-IN",
    text: m[3]!.trim(),
  };
}

export function rulesQa(text: string): LlmQa {
  const lines = parseTranscriptLines(text).filter((l) => !/^\s*(dictora|dictara|diktora)\b/i.test(l.text));
  const said = (l: TranscriptLine) => l.english || l.text;
  const items: LlmQa["items"] = [];
  const turns: LlmQa["turns"] = [];
  let pendingQ: TranscriptLine | null = null;
  let answers: TranscriptLine[] = [];
  const flush = () => {
    if (!pendingQ && !answers.length) return;
    const answer = answers.map(said).join(" ");
    const question = pendingQ ? said(pendingQ) : "(patient said)";
    items.push({
      sourceText: cleanSpaces([pendingQ?.text, ...answers.map((a) => a.text)].filter(Boolean).join(" ")),
      question,
      answer: answer || "—",
      originalText: answers.map((a) => a.text).join(" ") || "—",
      originalLang: answers[0]?.lang ?? pendingQ?.lang ?? "hi-IN",
      speakerInferred: [pendingQ, ...answers].some((l) => l?.speaker === "unknown"),
      lowConfidenceTerms: [],
    });
    pendingQ = null;
    answers = [];
  };
  const patientLines: TranscriptLine[] = [];
  for (const l of lines) {
    const isQuestion =
      l.speaker === "doctor" || (l.speaker === "unknown" && (asks(l.text) || asks(l.english ?? "")));
    if (!isQuestion) patientLines.push(l);
    turns.push({
      sourceText: l.text,
      speaker: isQuestion ? "doctor" : "patient",
      english: said(l),
      original: l.text,
      originalLang: l.lang,
    });
    if (isQuestion) {
      flush();
      pendingQ = l;
    } else {
      answers.push(l);
      if (!pendingQ) flush(); // no question asked: each thing the patient said is its own item (BUG-009)
    }
  }
  flush();

  // English first, when the speech service gave it; then the words as said.
  const saidBy = (ls: TranscriptLine[]) => ls.flatMap((l) => [l.english ?? "", l.text]).filter(Boolean);
  let chiefComplaint: string | null = null;
  for (const text of patientLines.flatMap((l) => saidBy([l]))) {
    const c = positive(text).find((x) => SYMPTOM.test(x));
    if (c) {
      chiefComplaint = tidyComplaint(c);
      break;
    }
  }
  const patientSaid = saidBy(patientLines).flatMap(positive);
  const currentMeds = [...new Set(patientSaid.flatMap((c) => findDrugs(c).map((h) => h.entry.generic)))];
  const chronic = CHRONIC.filter(([re]) => patientSaid.some((c) => re.test(c))).map(([, name]) => name);
  const allergies = new Set<string>();
  for (const c of saidBy(lines).flatMap(positive)) {
    const m = /([a-z]+)\s+(?:se\s+)?(?:allergy|allergic)|allerg(?:y|ic) (?:to|from)\s+([a-z]+)/i.exec(c);
    const what = (m?.[1] ?? m?.[2])?.toLowerCase();
    if (what && what.length >= 3 && !NOT_ALLERGEN.test(what)) allergies.add(what);
  }
  return {
    chiefComplaint,
    items: items.filter((i) => i.answer !== "—" || i.question !== "(patient said)"),
    turns,
    mentioned: { allergies: [...allergies], currentMeds, chronic },
  };
}
