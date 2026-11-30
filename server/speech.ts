import type { Config } from "./config.ts";
import { log } from "./log.ts";

/**
 * Cloud speech service for Indian languages: speech-to-text (with English
 * translation), text translation and text-to-speech. Server-only; the browser
 * talks to /api/speech/* and never sees the key. Contract: docs/integration.md.
 */
export type Transcript = {
  /** What was said, in the script of the language spoken. */
  text: string;
  /** English meaning of what was said (same as `text` when English was spoken). */
  english: string;
  /** Detected BCP-47 language code, e.g. "ta-IN". */
  lang: string;
};

export type Speech = {
  transcribe(audio: Blob, mode: "conversation" | "dictation", hint: string): Promise<Transcript>;
  translate(text: string, from: string, to: string): Promise<string>;
  speak(text: string, lang: string): Promise<string[]>;
};

export class SpeechError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type SttJson = { transcript?: string; language_code?: string | null };

export function createSpeech(cfg: Config): Speech | null {
  if (!cfg.SPEECH_API_KEY) return null;
  const base = cfg.SPEECH_API_BASE.replace(/\/+$/, "");
  const auth = { "api-subscription-key": cfg.SPEECH_API_KEY };

  async function call<T>(path: string, init: RequestInit, label: string): Promise<T> {
    const started = performance.now();
    let res: Response;
    try {
      res = await fetch(`${base}/${path}`, {
        ...init,
        headers: { ...auth, ...(init.headers as Record<string, string>) },
        signal: AbortSignal.timeout(cfg.SPEECH_TIMEOUT_MS),
      });
    } catch (err) {
      const cause =
        err instanceof Error ? String((err as { cause?: unknown }).cause ?? err.message) : String(err);
      log("warn", "speech_failed", {
        label,
        kind: "connection",
        cause: cause.slice(0, 160),
        ms: Math.round(performance.now() - started),
      });
      throw new SpeechError(err instanceof Error ? err.message : "connection failed", 502);
    }
    const ms = Math.round(performance.now() - started);
    if (!res.ok) {
      log("warn", "speech_failed", { label, kind: `api_${res.status}`, ms });
      throw new SpeechError(`speech service ${res.status}`, res.status);
    }
    log("info", "speech_call", { label, ms });
    return (await res.json()) as T;
  }

  const form = (audio: Blob, fields: Record<string, string>) => {
    const fd = new FormData();
    fd.append("file", audio, "speech.wav");
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    return fd;
  };

  return {
    async transcribe(audio, mode, hint) {
      if (mode === "dictation") {
        // The doctor dictates for the English record: always return English.
        const r = await call<SttJson>(
          "speech-to-text-translate",
          { method: "POST", body: form(audio, {}) },
          "stt_en",
        );
        const text = (r.transcript ?? "").trim();
        return { text, english: text, lang: r.language_code ?? "en-IN" };
      }
      // Conversation: keep the original words AND an English line. Auto-detect, so a
      // doctor switching between English and the patient's language is heard correctly.
      const [orig, eng] = await Promise.all([
        call<SttJson>(
          "speech-to-text",
          { method: "POST", body: form(audio, { language_code: "unknown" }) },
          "stt",
        ),
        call<SttJson>("speech-to-text-translate", { method: "POST", body: form(audio, {}) }, "stt_en").catch(
          () => null,
        ),
      ]);
      const text = (orig.transcript ?? "").trim();
      const lang = orig.language_code ?? hint;
      const english = lang.startsWith("en") ? text : (eng?.transcript ?? "").trim();
      return { text, english, lang };
    },

    async translate(text, from, to) {
      if (from === to || !text.trim()) return text;
      const out: string[] = [];
      for (const part of chunk(text, 900)) {
        const r = await call<{ translated_text?: string }>(
          "translate",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ input: part, source_language_code: from, target_language_code: to }),
          },
          "translate",
        );
        out.push(r.translated_text ?? "");
      }
      return out.join(" ").trim();
    },

    async speak(text, lang) {
      const parts = chunk(text, 450);
      const audios = await Promise.all(
        parts.map((part) =>
          call<{ audios?: string[] }>(
            "text-to-speech",
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ text: part, target_language_code: lang }),
            },
            "tts",
          ).then((r) => r.audios?.[0] ?? ""),
        ),
      );
      return audios.filter(Boolean);
    },
  };
}

/** Split text at sentence ends so each piece stays under `max` characters. */
export function chunk(text: string, max: number): string[] {
  const sentences = text
    .split(/(?<=[.!?।\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (s.length > max) {
      if (cur) out.push(cur);
      cur = "";
      for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max));
      continue;
    }
    if (cur && cur.length + 1 + s.length > max) {
      out.push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) out.push(cur);
  return out;
}
