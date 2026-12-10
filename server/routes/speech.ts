import { Hono } from "hono";
import { z } from "zod";
import { LangCode } from "../../shared/schemas/api.ts";
import { ApiError, body, notFound, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { assertCaptureAllowed } from "../consent.ts";
import { chunk, SpeechError } from "../speech.ts";

/** Longest chunk the browser sends: ~30 s of 16 kHz mono 16-bit WAV is under 1 MB. */
const MAX_AUDIO_BYTES = 2_000_000;

const TranscribeQuery = z.object({
  mode: z.enum(["conversation", "dictation"]).default("conversation"),
  lang: LangCode.default("en-IN"),
  /** The consult's visit: conversation audio for a visit needs its consent (BUG-003). */
  visitId: z.string().min(1).max(64).optional(),
});

function unavailable(): ApiError {
  return new ApiError(
    503,
    "speech_unavailable",
    "Cloud speech is not set up.",
    "Using the browser microphone instead. Set SPEECH_API_KEY for Indian-language speech.",
  );
}

/** Sent as Retry-After on a 429 when the provider gave none. */
const DEFAULT_RETRY_AFTER_SEC = 5;

/**
 * What the browser hears when the provider fails (BUG-097): busy → 429 with Retry-After; a refused
 * key → 503, like "not set up"; a 5xx, timeout, connection failure or unreadable reply → 502.
 */
export function speechError(err: SpeechError): ApiError {
  if (err.kind === "busy") {
    const wait = err.retryAfterSec ?? DEFAULT_RETRY_AFTER_SEC;
    return new ApiError(
      429,
      "speech_busy",
      "The speech service is busy.",
      `Wait ${wait} seconds and try again, or type / dictate with Wispr Flow.`,
      { upstream: err.status, retryAfter: wait },
      { "retry-after": String(wait) },
    );
  }
  if (err.kind === "auth")
    return new ApiError(
      503,
      "speech_unavailable",
      "Cloud speech is not available: the speech service refused the key.",
      "Type, or dictate with Wispr Flow. The server's speech key needs checking.",
      { upstream: err.status },
    );
  return new ApiError(
    502,
    "speech_failed",
    err.kind === "timeout"
      ? "The speech service did not answer in time."
      : "The speech service did not answer.",
    "Try again, or type / dictate with Wispr Flow.",
    { upstream: err.status, reason: err.kind },
  );
}

export function speechRoutes(d: Deps, limits: Limits) {
  const r = new Hono();
  const fail = (err: unknown): never => {
    if (err instanceof SpeechError) throw speechError(err);
    throw err;
  };

  r.post("/speech/transcribe", async (c) => {
    if (!d.speech) throw unavailable();
    const q = TranscribeQuery.safeParse(c.req.query());
    if (!q.success) throw new ApiError(400, "invalid_query", "Invalid mode or lang.", "Check the request.");
    // A conversation chunk makes two upstream calls (original words + English).
    limits.speech(c, q.data.mode === "conversation" ? 2 : 1);
    if (q.data.mode === "conversation" && q.data.visitId) {
      const visit = d.repos.visits.get(q.data.visitId);
      if (!visit) throw notFound("Visit");
      assertCaptureAllowed(visit, "conversation");
    }
    const buf = await c.req.arrayBuffer();
    if (buf.byteLength < 1000)
      throw new ApiError(400, "empty_audio", "No audio received.", "Speak a little longer and try again.");
    if (buf.byteLength > MAX_AUDIO_BYTES)
      throw new ApiError(
        400,
        "audio_too_long",
        "Audio chunk is too long.",
        "Chunks must be under 30 seconds.",
      );
    const audio = new Blob([buf], { type: c.req.header("content-type") ?? "audio/wav" });
    const t = await d.speech.transcribe(audio, q.data.mode, q.data.lang).catch(fail);
    return c.json(t);
  });

  r.post("/speech/speak", async (c) => {
    if (!d.speech || !d.cfg.tts) throw unavailable();
    limits.speech(c);
    const { text, lang } = await body(c, z.object({ text: z.string().min(1).max(3000), lang: LangCode }));
    // One request can be up to 7 text-to-speech calls: count each part (BUG-082). The first unit was taken above.
    limits.speech(c, Math.max(0, chunk(text, 450).length - 1));
    const audios = await d.speech.speak(text, lang).catch(fail);
    return c.json({ audios, mime: "audio/wav" });
  });

  r.post("/speech/translate", async (c) => {
    if (!d.speech) throw unavailable();
    limits.speech(c);
    const { text, from, to } = await body(
      c,
      z.object({ text: z.string().min(1).max(3000), from: LangCode, to: LangCode }),
    );
    limits.speech(c, Math.max(0, chunk(text, 900).length - 1));
    return c.json({ text: await d.speech.translate(text, from, to).catch(fail) });
  });

  return r;
}
