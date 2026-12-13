import { z } from "zod";
import type { Config } from "./config.ts";
import { log } from "./log.ts";

/**
 * Cloud speech service for Indian languages: speech-to-text (with English
 * translation), text translation and text-to-speech. Server-only; the browser
 * talks to /api/speech/* and never sees the key. Contract: docs/voice.md.
 */
type Transcript = {
  /** What was said, in the script of the language spoken. */
  text: string;
  /** English meaning of what was said (same as `text` when English was spoken). */
  english: string;
  /** Detected BCP-47 language code, e.g. "ta-IN". */
  lang: string;
};

export type Speech = {
  /** `signal` ends the call early: the time a listener has left before the browser gives up. */
  transcribe(
    audio: Blob,
    mode: "conversation" | "dictation",
    hint: string,
    signal?: AbortSignal,
  ): Promise<Transcript>;
  /** `signal` lets the caller end every chunk's call early (the instructions route's deadline). */
  translate(text: string, from: string, to: string, signal?: AbortSignal): Promise<string>;
  speak(text: string, lang: string): Promise<string[]>;
};

/**
 * Why a call failed; the route maps it to what the browser hears:
 *   busy (429) → 429 speech_busy · auth (401/403) → 503 speech_unavailable ·
 *   upstream (5xx, other 4xx), timeout, connection, bad_response → 502 speech_failed
 */
export type SpeechFailure = "busy" | "auth" | "upstream" | "timeout" | "connection" | "bad_response";

export class SpeechError extends Error {
  /** The provider's HTTP status; null when no answer came (timeout, connection). */
  readonly status: number | null;
  readonly kind: SpeechFailure;
  /** For "busy": how long the provider asked us to wait (its Retry-After), in seconds. */
  readonly retryAfterSec: number | null;
  constructor(
    message: string,
    status: number | null,
    kind: SpeechFailure = failureOf(status),
    retryAfterSec: number | null = null,
  ) {
    super(message);
    this.status = status;
    this.kind = kind;
    this.retryAfterSec = retryAfterSec;
  }
}

function failureOf(status: number | null): SpeechFailure {
  if (status === 429) return "busy";
  if (status === 401 || status === 403) return "auth";
  return status == null ? "connection" : "upstream";
}

/** Seconds from a Retry-After header (seconds or an HTTP date), kept within 1–120 s. */
function retryAfterSec(header: string | null): number | null {
  if (!header) return null;
  const v = header.trim();
  const sec = /^\d+$/.test(v) ? Number(v) : Math.ceil((Date.parse(v) - Date.now()) / 1000);
  return Number.isFinite(sec) ? Math.min(120, Math.max(1, sec)) : null;
}

/* The provider's replies, validated: a changed or broken reply is an error, not a crash or a silent "". */
const SttReply = z.object({ transcript: z.string(), language_code: z.string().nullish() });
const TranslateReply = z.object({ translated_text: z.string() });
const TtsReply = z.object({ audios: z.array(z.string()) });

export function createSpeech(
  cfg: Config,
  deps: { fetch?: typeof fetch; retryDelayMs?: number } = {},
): Speech | null {
  if (!cfg.SPEECH_API_KEY) return null;
  const base = cfg.SPEECH_API_BASE.replace(/\/+$/, "");
  const auth = { "api-subscription-key": cfg.SPEECH_API_KEY };
  const fetchFn: typeof fetch = deps.fetch ?? ((input, init) => fetch(input, init));
  const retryDelayMs = deps.retryDelayMs ?? 300;

  /**
   * One provider call. SPEECH_TIMEOUT_MS covers both attempts: a 5xx is retried once; a 429,
   * 401/403, other 4xx, a timeout or an unreadable reply is not. Logs codes, never content.
   */
  async function call<S extends z.ZodType>(
    path: string,
    init: RequestInit,
    label: string,
    schema: S,
    signal?: AbortSignal,
  ): Promise<z.infer<S>> {
    const started = performance.now();
    const deadline = AbortSignal.any(
      [AbortSignal.timeout(cfg.SPEECH_TIMEOUT_MS), signal].filter((s): s is AbortSignal => Boolean(s)),
    );
    const ms = () => Math.round(performance.now() - started);
    const noAnswer = (err: unknown): SpeechError => {
      if (deadline.aborted) {
        log("warn", "speech_failed", { label, kind: "timeout", ms: ms() });
        return new SpeechError("speech service timed out", null, "timeout");
      }
      const cause =
        err instanceof Error ? String((err as { cause?: unknown }).cause ?? err.message) : String(err);
      log("warn", "speech_failed", { label, kind: "connection", cause: cause.slice(0, 160), ms: ms() });
      return new SpeechError("speech service unreachable", null, "connection");
    };
    for (let attempt = 1; ; attempt++) {
      let res: Response;
      try {
        res = await fetchFn(`${base}/${path}`, {
          ...init,
          headers: { ...auth, ...(init.headers as Record<string, string>) },
          signal: deadline,
        });
      } catch (err) {
        throw noAnswer(err);
      }
      if (res.ok) {
        let json: unknown;
        try {
          json = await res.json();
        } catch (err) {
          if (deadline.aborted) throw noAnswer(err);
          json = undefined; // not JSON (a proxy's HTML page): handled as a bad reply below
        }
        const parsed = schema.safeParse(json);
        if (!parsed.success) {
          log("warn", "speech_failed", { label, kind: "bad_response", ms: ms() });
          throw new SpeechError("speech service sent an unreadable reply", res.status, "bad_response");
        }
        log("info", "speech_call", { label, ms: ms(), ...(attempt > 1 ? { attempt } : {}) });
        return parsed.data;
      }
      log("warn", "speech_failed", { label, kind: `api_${res.status}`, attempt, ms: ms() });
      // Free the connection; not awaited, as a cancel may wait on a stream it doesn't own.
      void res.body?.cancel().catch(() => undefined);
      if (res.status >= 500 && attempt === 1) {
        await new Promise((r) => setTimeout(r, retryDelayMs));
        if (deadline.aborted) throw noAnswer(deadline.reason);
        continue;
      }
      const wait = res.status === 429 ? retryAfterSec(res.headers.get("retry-after")) : null;
      throw new SpeechError(`speech service ${res.status}`, res.status, failureOf(res.status), wait);
    }
  }

  const form = (audio: Blob, fields: Record<string, string>) => {
    const fd = new FormData();
    fd.append("file", audio, "speech.wav");
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    return fd;
  };
  /** The pinned model or voice fields, when set; empty ones are left out. */
  const pins = (fields: Record<string, string>): Record<string, string> =>
    Object.fromEntries(Object.entries(fields).filter(([, v]) => v));
  const sttTranslatePins = pins({ model: cfg.SPEECH_STT_TRANSLATE_MODEL });

  return {
    async transcribe(audio, mode, hint, signal) {
      if (mode === "dictation") {
        // The doctor dictates for the English record: always return English.
        const r = await call(
          "speech-to-text-translate",
          { method: "POST", body: form(audio, sttTranslatePins) },
          "stt_en",
          SttReply,
          signal,
        );
        const text = r.transcript.trim();
        return { text, english: text, lang: r.language_code ?? "en-IN" };
      }
      // Conversation: keep the original words AND an English line. Auto-detect, so a
      // doctor switching between English and the patient's language is heard correctly.
      const [orig, eng] = await Promise.all([
        call(
          "speech-to-text",
          {
            method: "POST",
            body: form(audio, { language_code: "unknown", ...pins({ model: cfg.SPEECH_STT_MODEL }) }),
          },
          "stt",
          SttReply,
          signal,
        ),
        call(
          "speech-to-text-translate",
          { method: "POST", body: form(audio, sttTranslatePins) },
          "stt_en",
          SttReply,
          signal,
        ).catch(() => null),
      ]);
      const text = orig.transcript.trim();
      const lang = orig.language_code ?? hint;
      const english = lang.startsWith("en") ? text : (eng?.transcript ?? "").trim();
      return { text, english, lang };
    },

    async translate(text, from, to, signal) {
      if (from === to || !text.trim()) return text;
      const out: string[] = [];
      for (const part of chunk(text, 900)) {
        const r = await call(
          "translate",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              input: part,
              source_language_code: from,
              target_language_code: to,
              ...pins({ model: cfg.SPEECH_TRANSLATE_MODEL }),
            }),
          },
          "translate",
          TranslateReply,
          signal,
        );
        out.push(r.translated_text);
      }
      return out.join(" ").trim();
    },

    async speak(text, lang) {
      const parts = chunk(text, 450);
      const audios = await Promise.all(
        parts.map((part) =>
          call(
            "text-to-speech",
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              // The provider's text-to-speech field is `language_code`.
              body: JSON.stringify({
                text: part,
                language_code: lang,
                ...pins({ model: cfg.SPEECH_TTS_MODEL, speaker: cfg.SPEECH_TTS_SPEAKER }),
              }),
            },
            "tts",
            TtsReply,
          ).then((r) => r.audios[0] ?? ""),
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
