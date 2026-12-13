import type { LlmQa } from "../schemas/llm.ts";
import { findDrugs } from "../clinical/match.ts";
import { cleanSpaces } from "./numbers.ts";
import { attributeLine, isCommand, type Role, type SpeakerContext } from "./speaker-rules.ts";
import { anyScriptWord } from "./words.ts";

export type TranscriptLine = {
  speaker: "doctor" | "patient" | "companion" | "unknown";
  /** A companion's relation to the patient ("Father"), when the line says it. */
  label?: string | null;
  lang: string;
  text: string;
  /** English meaning from the speech service, when the line was not spoken in English. */
  english?: string;
};

/* What the patient said about themselves: the first complaint, medicines, long-term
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
/** Words that sit before "allergy" but name no allergen: "koi allergy nahi". */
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
    // A companion's words: "my son has fever" → "Fever", "usko bukhar hai" → "Bukhar hai".
    .replace(
      /^(?:(?:(?:(?:my|our)\s+)?(?:little\s+)?(?:daughter|son|baby|child|kid|wife|husband|mother|father|mom|mum|dad)|she|he)\s+(?:has|is|had|was)(?:\s+(?:had|been|having|got|getting))*|usko|unko|isko|inko|use|उसको|उसे|उनको|इसको|इसे)\s+/iu,
      "",
    )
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

/** `speaker[Label] (lang): text`; the label is a companion's relation ("companion[Father] (ta-IN): …"). */
function parseLine(l: string): TranscriptLine {
  const m =
    /^(doctor|dr|patient|pt|companion|unknown)(?:\[([^\]\n]{1,40})\])?\s*(?:\(([a-z]{2}-[A-Z]{2})\))?\s*:\s*(.*)$/i.exec(
      l,
    );
  if (!m) return { speaker: "unknown", lang: "hi-IN", text: l };
  const sp = m[1]!.toLowerCase();
  const speaker = sp.startsWith("d")
    ? "doctor"
    : sp.startsWith("p")
      ? "patient"
      : sp === "companion"
        ? "companion"
        : "unknown";
  return {
    speaker,
    ...(speaker === "companion" ? { label: m[2]?.trim() || null } : {}),
    lang: m[3] ?? "hi-IN",
    text: m[4]!.trim(),
  };
}

/** One voice's words: a tagged line as it is, or a part of an untagged line with its guessed speaker. */
type Voiced = {
  speaker: Role;
  label: string | null;
  inferred: boolean;
  lang: string;
  text: string;
  english?: string;
};

/**
 * Tagged lines keep their speaker and are never re-split. An untagged ("unknown") line is split where the
 * voice changes and each part's speaker guessed (speaker-rules.ts); once a companion has said who
 * she is ("my son …", or a companion[Father] tag), her later guessed lines carry that relation too.
 */
function voices(lines: TranscriptLine[], ctx: SpeakerContext): Voiced[] {
  const out: Voiced[] = [];
  let relation: string | null = null;
  for (const l of lines) {
    if (l.speaker !== "unknown") {
      const label = l.speaker === "companion" ? (l.label ?? null) : null;
      relation = label ?? relation;
      out.push({
        speaker: l.speaker,
        label,
        inferred: false,
        lang: l.lang,
        text: l.text,
        english: l.english,
      });
      continue;
    }
    for (const u of attributeLine(l.text, ctx, { lang: l.lang, english: l.english })) {
      if (isCommand(u.text)) continue;
      if (u.speaker === "companion") relation = u.label ?? relation;
      out.push({
        speaker: u.speaker,
        label: u.speaker === "companion" ? (u.label ?? relation) : null,
        inferred: true,
        lang: l.lang,
        text: u.text,
        ...(u.text === l.text && l.english ? { english: l.english } : {}),
      });
    }
  }
  return out;
}

/** Q&A items and conversation turns from a transcript; `ctx` (the patient's age) helps guess who spoke. */
export function rulesQa(text: string, ctx: SpeakerContext = {}): LlmQa {
  const lines = parseTranscriptLines(text).filter((l) => !isCommand(l.text));
  const said = (l: Voiced) => l.english || l.text;
  const items: LlmQa["items"] = [];
  const turns: LlmQa["turns"] = [];
  let pendingQ: Voiced | null = null;
  let answers: Voiced[] = [];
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
      speakerInferred: [pendingQ, ...answers].some((l) => l?.inferred),
      lowConfidenceTerms: [],
    });
    pendingQ = null;
    answers = [];
  };
  // What the patient said, and what someone with her said about her: both are her history.
  const patientLines: Voiced[] = [];
  for (const l of voices(lines, ctx)) {
    const isQuestion = l.speaker === "doctor";
    if (!isQuestion) patientLines.push(l);
    turns.push({
      sourceText: l.text,
      speaker: l.speaker,
      label: l.speaker === "companion" ? l.label : null,
      english: said(l),
      original: l.text,
      originalLang: l.lang,
    });
    if (isQuestion) {
      flush();
      pendingQ = l;
    } else {
      answers.push(l);
      if (!pendingQ) flush(); // no question asked: each thing the patient said is its own item
    }
  }
  flush();

  // English first, when the speech service gave it; then the words as said.
  const saidBy = (ls: { english?: string; text: string }[]) =>
    ls.flatMap((l) => [l.english ?? "", l.text]).filter(Boolean);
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
