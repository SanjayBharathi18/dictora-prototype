import { z } from "zod";
import { LlmUnusable, type LlmCall } from "../ai/llm.ts";
import { promptText } from "../ai/prompt-input.ts";
import { log } from "../log.ts";
import { SpeechError, type Speech } from "../speech.ts";
import { languageName } from "../../shared/i18n/languages.ts";

/**
 * Listening: one clip of the consultation, heard as a person would: who spoke (the doctor, the patient,
 * or someone with the patient, with their relation), the words exactly as said with the language mix kept, and
 * an English line for each turn. The model hears the audio itself, so voices are told apart by how they sound,
 * and roles by what is said, with the visit's last lines as context. When the model is not set up or fails, the
 * speech service transcribes the clip as one line whose speaker is unknown (the write-up then infers it).
 */

/** What the model returns for a consultation clip. */
export const LlmHeard = z.object({
  turns: z.array(
    z.object({
      speaker: z.enum(["doctor", "patient", "companion"]),
      label: z.string().nullable(),
      lang: z.string(),
      text: z.string(),
      english: z.string(),
    }),
  ),
});

/** What the model returns for a dictation clip. */
const LlmDictated = z.object({ text: z.string(), english: z.string() });

export type HeardTurn = {
  speaker: "doctor" | "patient" | "companion" | "unknown";
  /** A companion's relation to the patient ("Father"); null for everyone else. */
  label: string | null;
  lang: string;
  text: string;
  english: string;
};

type Heard = {
  /** All the turns' words, in order (what older callers read). */
  text: string;
  english: string;
  lang: string;
  turns: HeardTurn[];
  /** Who heard it: the model ("gemini") or the speech service ("speech"). */
  engine: "gemini" | "speech";
};

export type ListenContext = {
  /** The patient's usual language: the hint when a turn's language is unclear. */
  lang: string;
  patient?: { ageYears: number | null; sex: "M" | "F" | "O" | null } | null;
  /** The visit's last transcript lines, oldest first. */
  recent?: readonly { speaker: string; label?: string | null; text: string; english?: string | null }[];
};

export type Listener = {
  /** A clip of the consultation: turns by voice and role. The model first, then the speech service. */
  conversation(audio: Blob, ctx: ListenContext): Promise<Heard>;
  /** A short answer (consent, yes/no, a command): the speech service first, as it is quicker, then the model. */
  answer(audio: Blob, ctx: ListenContext): Promise<Heard>;
  /** The doctor's dictation, for the English record. The model first, then the speech service. */
  dictation(audio: Blob, ctx: ListenContext): Promise<Heard>;
};

const CODES = new Set(["hi", "kn", "ta", "te", "bn", "mr", "en"]);
/** Scripts → language, for a turn whose code is missing or not one of ours. */
const SCRIPTS: [RegExp, string][] = [
  [/[\u0B80-\u0BFF]/, "ta-IN"],
  [/[\u0C80-\u0CFF]/, "kn-IN"],
  [/[\u0C00-\u0C7F]/, "te-IN"],
  [/[\u0980-\u09FF]/, "bn-IN"],
  [/[\u0900-\u097F]/, "hi-IN"],
];

/**
 * One of our language codes. The script the words are written in decides first (the model sometimes calls
 * "Dolo போட்டேன்" English): the patient's own language when its script is there at all (the model once wrote
 * "Hello" in Bengali letters inside a Tamil line), else the script with the most letters. Devanagari is Hindi or
 * Marathi: the model's code, else the patient's language, says which. With no Indian script: the model's code
 * when it is one of ours, else English for Latin letters, else the hint.
 */
export function langOf(code: string, text: string, hint: string): string {
  const base = code.trim().toLowerCase().split(/[-_]/)[0] ?? "";
  const devanagari = () => (base === "mr" || (base !== "hi" && hint === "mr-IN") ? "mr-IN" : "hi-IN");
  const own = SCRIPTS.find(([, lang]) => lang === hint || (lang === "hi-IN" && hint === "mr-IN"));
  if (own?.[0].test(text)) return own[1] === "hi-IN" ? devanagari() : hint;
  let script: string | null = null;
  let most = 0;
  for (const [re, lang] of SCRIPTS) {
    const n = text.match(new RegExp(re.source, "g"))?.length ?? 0;
    if (n > most) [script, most] = [lang, n];
  }
  if (script === "hi-IN") return devanagari();
  if (script) return script;
  if (CODES.has(base)) return `${base}-IN`;
  return /[a-z]/i.test(text) ? "en-IN" : hint;
}

/** "the patient's father" → "Father"; generic words are no relation. Letters, spaces and hyphens only. */
export function relation(label: string | null | undefined): string | null {
  const t = (label ?? "")
    .replace(/[^\p{L}\p{M}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:(?:the|an|a|her|his|their|my|patient\s+s|patients|patient)\s+)+/i, "")
    .slice(0, 40)
    .trim();
  if (
    !t ||
    /^(?:companion|unknown|none|null|n\s?a|not\s+(?:specified|known|clear|stated)|other|person|someone|relative|attendant\s+unknown|speaker(?:\s*\d+)?)$/i.test(
      t,
    )
  )
    return null;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Control characters out (the model once answered "\u0000" for a clip it could not make out), spaces tidied. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b\ufeff]/g;
const clean = (s: string) => s.replace(CONTROL, " ").replace(/\s+/g, " ").trim();

/**
 * The model's turns made safe to show: our language codes, a relation only for a companion, no empty turns,
 * and one person's turns in a row joined (the model sometimes splits a sentence).
 */
export function tidyTurns(raw: z.infer<typeof LlmHeard>["turns"], hint: string): HeardTurn[] {
  const out: HeardTurn[] = [];
  for (const t of raw) {
    const text = clean(t.text);
    const english = clean(t.english);
    if (!text && !english) continue;
    const lang = langOf(t.lang, text, hint);
    const turn: HeardTurn = {
      speaker: t.speaker,
      label: t.speaker === "companion" ? relation(t.label) : null,
      lang,
      text: text || english,
      english: english || (lang === "en-IN" ? text : ""),
    };
    const prev = out.at(-1);
    if (prev && prev.speaker === turn.speaker && prev.label === turn.label) {
      prev.text = `${prev.text} ${turn.text}`;
      // A turn with no English keeps its words, so the meaning is not lost when two are joined.
      prev.english = [prev.english || prev.text, turn.english || turn.text].filter(Boolean).join(" ");
      if (prev.lang === "en-IN" && turn.lang !== "en-IN") prev.lang = turn.lang;
      continue;
    }
    out.push(turn);
  }
  return out;
}

/** The clip as one line, for callers that read only text/english/lang. */
function heard(turns: HeardTurn[], hint: string, engine: Heard["engine"]): Heard {
  return {
    text: turns.map((t) => t.text).join(" "),
    english: turns.map((t) => t.english || t.text).join(" "),
    lang: turns.find((t) => t.lang !== "en-IN")?.lang ?? turns[0]?.lang ?? hint,
    turns,
    engine,
  };
}

const SEX: Record<string, string> = { M: "male", F: "female", O: "other" };

/** The model's input besides the audio. Every recorded word goes through promptText(). */
export function listenInput(ctx: ListenContext): string {
  const who = [
    ctx.patient?.ageYears != null ? `${ctx.patient.ageYears} years` : null,
    ctx.patient?.sex ? SEX[ctx.patient.sex] : null,
  ].filter(Boolean);
  const recent = (ctx.recent ?? []).slice(-10);
  // A label comes from the database, which any client can write: letters only, through relation().
  const roleOf = (l: { speaker: string; label?: string | null }) => {
    const rel = l.speaker === "companion" ? relation(l.label) : null;
    const role = /^(doctor|patient|companion|unknown)$/.test(l.speaker) ? l.speaker : "unknown";
    return rel ? `companion (${promptText(rel)})` : role;
  };
  const voices = [...new Set(recent.filter((l) => l.speaker !== "unknown").map(roleOf))];
  const lines = recent.map((l) => {
    const said = (l.english || l.text).replace(/\s+/g, " ").trim().slice(0, 300);
    return `${roleOf(l)}: ${promptText(said)}`;
  });
  return [
    `<patient>${who.length ? `${who.join(", ")}; ` : ""}usually speaks ${languageName(ctx.lang)} (${ctx.lang})</patient>`,
    `<voices_so_far>${voices.length ? voices.join(", ") : "none yet"}</voices_so_far>`,
    `<conversation_so_far>\n${lines.length ? lines.join("\n") : "(the conversation starts with this clip)"}\n</conversation_so_far>`,
    "The audio clip follows.",
  ].join("\n");
}

/** Model failures in a row before the model is skipped, and for how long. */
const PAUSE_AFTER = 3;
const PAUSE_MS = 60_000;

const toBase64 = async (audio: Blob) => Buffer.from(await audio.arrayBuffer()).toString("base64");

export function createListener(deps: {
  /** The model, only when the server runs live (LLM_MODE): rules mode never sends audio to it. */
  llm: LlmCall | null;
  speech: Speech | null;
  prompts: { listen: string; "listen-dictation": string };
  /** The longest the model may take on a conversation clip (8 s): the speech service still has time after it. */
  modelMs?: number;
  now?: () => number;
}): Listener | null {
  const { llm, speech, prompts } = deps;
  if (!llm && !speech) return null;
  const modelMs = deps.modelMs ?? 8000;
  // Dictation's browser deadline is 10 s: with a speech service to fall back on, the model gets 5 s of it.
  const dictationModelMs = speech ? Math.min(modelMs, 5000) : 8500;
  const now = deps.now ?? Date.now;

  /*
   * A failing or slow model must not add its 8 s to every clip: after 3 failures in a row it is skipped for 60 s
   * while the speech service answers at once, then tried again. Only when there is a speech service to answer.
   */
  let modelFailures = 0;
  let pausedUntil = 0;
  const modelFirst = () => Boolean(llm) && (!speech || modelFailures < PAUSE_AFTER || now() >= pausedUntil);
  function modelFailed(err: unknown, mode: string): void {
    modelFailures++;
    log("warn", "listen_failed", {
      engine: "gemini",
      mode,
      kind: err instanceof LlmUnusable ? err.kinds.join(",").slice(0, 80) || "unusable" : errName(err),
    });
    if (speech && modelFailures >= PAUSE_AFTER) {
      pausedUntil = now() + PAUSE_MS;
      log("warn", "listen_paused", { engine: "gemini", failures: modelFailures, sec: PAUSE_MS / 1000 });
    }
  }

  /** The speech service, within the time the browser has left for this clip. */
  const until = (budgetMs: number) => {
    const end = now() + budgetMs;
    return () => AbortSignal.timeout(Math.max(1500, end - now()));
  };

  async function byModel(audio: Blob, ctx: ListenContext): Promise<Heard> {
    const started = performance.now();
    const r = await llm!({
      system: prompts.listen,
      user: listenInput(ctx),
      schema: LlmHeard,
      label: "listen",
      images: [{ mime: "audio/wav", base64: await toBase64(audio) }],
      signal: AbortSignal.timeout(modelMs),
    });
    const turns = tidyTurns(r.turns, ctx.lang);
    // Counts and roles only: never the words (code rule 9, no health data in logs).
    log("info", "listen", {
      engine: "gemini",
      turns: turns.length,
      roles: [...new Set(turns.map((t) => t.speaker))],
      ms: Math.round(performance.now() - started),
    });
    return heard(turns, ctx.lang, "gemini");
  }

  async function bySpeech(audio: Blob, ctx: ListenContext, signal: AbortSignal): Promise<Heard> {
    const t = await speech!.transcribe(audio, "conversation", ctx.lang, signal);
    const text = t.text.trim();
    const turns: HeardTurn[] = text
      ? [{ speaker: "unknown", label: null, lang: t.lang || ctx.lang, text, english: t.english.trim() }]
      : [];
    return heard(turns, ctx.lang, "speech");
  }

  /** The model's answer, or a speech failure the route maps for the browser (busy 429, refused 503, else 502). */
  async function modelOrFail(audio: Blob, ctx: ListenContext): Promise<Heard> {
    try {
      const r = await byModel(audio, ctx);
      modelFailures = 0;
      return r;
    } catch (err) {
      modelFailed(err, "answer");
      throw asSpeechError(err);
    }
  }

  /** The model failed or heard nothing: the speech service, when there is one; else the failure stands. */
  async function modelThenSpeech(audio: Blob, ctx: ListenContext): Promise<Heard> {
    const left = until(CONVERSATION_MS);
    if (!modelFirst()) return bySpeech(audio, ctx, left());
    let fromModel: Heard | null = null;
    try {
      fromModel = await byModel(audio, ctx);
      modelFailures = 0;
    } catch (err) {
      modelFailed(err, "conversation");
      if (!speech) throw asSpeechError(err);
    }
    if (fromModel && (fromModel.turns.length || !speech)) return fromModel;
    try {
      return await bySpeech(audio, ctx, left());
    } catch (err) {
      // The model heard the clip and found no words: that answer stands, so the browser keeps cloud speech.
      if (fromModel) return fromModel;
      throw err;
    }
  }

  return {
    conversation: modelThenSpeech,

    async answer(audio, ctx) {
      if (!speech) return modelOrFail(audio, ctx);
      const left = until(CONVERSATION_MS);
      let empty: Heard | null = null;
      try {
        const r = await bySpeech(audio, ctx, left());
        if (r.turns.length || !modelFirst()) return r;
        empty = r;
      } catch (err) {
        if (!modelFirst()) throw err; // no model, or it is paused
      }
      try {
        return await modelOrFail(audio, ctx);
      } catch (err) {
        // The speech service heard nothing and the model failed: "nothing heard" is still the answer.
        if (empty) return empty;
        throw err;
      }
    },

    async dictation(audio) {
      const left = until(DICTATION_MS);
      if (llm && modelFirst()) {
        try {
          const started = performance.now();
          const r = await llm({
            system: prompts["listen-dictation"],
            user: "The audio clip follows.",
            schema: LlmDictated,
            label: "listen_dictation",
            images: [{ mime: "audio/wav", base64: await toBase64(audio) }],
            signal: AbortSignal.timeout(dictationModelMs),
          });
          const english = r.english.trim() || r.text.trim();
          log("info", "listen", {
            engine: "gemini",
            mode: "dictation",
            ms: Math.round(performance.now() - started),
          });
          const turn: HeardTurn = { speaker: "doctor", label: null, lang: "en-IN", text: english, english };
          modelFailures = 0;
          // The record is English: the dictation box takes `text`, so it carries the English.
          return { ...heard(english ? [turn] : [], "en-IN", "gemini"), lang: "en-IN" };
        } catch (err) {
          modelFailed(err, "dictation");
          if (!speech) throw asSpeechError(err);
        }
      }
      const t = await speech!.transcribe(audio, "dictation", "en-IN", left());
      const text = t.text.trim();
      const turn: HeardTurn = { speaker: "doctor", label: null, lang: "en-IN", text, english: text };
      return { ...heard(text ? [turn] : [], "en-IN", "speech"), lang: t.lang || "en-IN" };
    },
  };
}

/** The browser's deadlines per clip (src/voice/cloud.ts CHUNK_TIMEOUT_MS), less the upload and the reply. */
const CONVERSATION_MS = 13_500;
const DICTATION_MS = 9_000;

const errName = (err: unknown) => (err instanceof Error ? err.name : "other");

/**
 * A model failure as the browser should hear it: the quota used up on every model → busy (429, a strike);
 * a refused key → unavailable (503, the browser mic at once); anything else → 502.
 */
function asSpeechError(err: unknown): SpeechError {
  const kinds = err instanceof LlmUnusable ? err.kinds : [];
  if (kinds.length && kinds.every((k) => k === "api_429"))
    return new SpeechError("model busy", 429, "busy", 10);
  if (kinds.some((k) => k === "api_401" || k === "api_403"))
    return new SpeechError("model refused", 403, "auth");
  return new SpeechError("listening failed", null, "upstream");
}
