import type { LlmQa } from "../schemas/llm.ts";
import { cleanSpaces } from "./numbers.ts";

export type TranscriptLine = {
  speaker: "doctor" | "patient" | "unknown";
  lang: string;
  text: string;
  /** English meaning from the speech service, when the line was not spoken in English. */
  english?: string;
};

const QUESTION_RE =
  /\?\s*$|^(kab|kya|kaise|kitne|kitna|kahan|kaun|koi|since|how|what|when|where|which|any|do you|did you|are you|is there|have you|enu|yenu|eppo|enna|ela|emi|ki|kobe|kay|kadhi)\b/i;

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
  for (const l of lines) {
    const asks = QUESTION_RE.test(l.text) || QUESTION_RE.test(l.english ?? "");
    const isQuestion = l.speaker === "doctor" || (l.speaker === "unknown" && asks);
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
    }
  }
  flush();
  const allText = lines.map((l) => `${l.text} ${l.english ?? ""}`).join(" ");
  const allergyM = /([a-z]+)\s+(?:se\s+)?(?:allergy|allergic)|allerg(?:y|ic) (?:to|from)\s+([a-z]+)/i.exec(
    allText,
  );
  return {
    chiefComplaint: null,
    items: items.filter((i) => i.answer !== "—" || i.question !== "(patient said)"),
    turns,
    mentioned: {
      allergies: allergyM ? [(allergyM[1] ?? allergyM[2])!.toLowerCase()] : [],
      currentMeds: [],
      chronic: [],
    },
  };
}
