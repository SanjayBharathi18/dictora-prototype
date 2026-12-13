import { Hono } from "hono";
import { z } from "zod";
import { LangCode } from "../../shared/schemas/api.ts";
import { ApiError, body, notFound, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { assertCaptureAllowed } from "../consent.ts";
import { chunk, SpeechError } from "../speech.ts";
import { createListener, type ListenContext } from "../voice/listen.ts";

/** Longest chunk the browser sends: ~30 s of 16 kHz mono 16-bit WAV is under 1 MB. */
const MAX_AUDIO_BYTES = 2_000_000;

const TranscribeQuery = z.object({
  mode: z.enum(["conversation", "dictation"]).default("conversation"),
  lang: LangCode.default("en-IN"),
  /** The consult's visit: conversation audio for a visit needs its consent. */
  visitId: z.string().min(1).max(64).optional(),
});

function unavailable(): ApiError {
  return new ApiError(
    503,
    "speech_unavailable",
    "Cloud speech is not set up.",
    "Using the browser microphone instead. Set GEMINI_API_KEY (or SPEECH_API_KEY) for Indian-language speech.",
  );
}

/** The audio types a clip may come in; the model hears WAV (the browser always sends 16 kHz WAV). */
const WAV = new Set(["audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"]);

/** Sent as Retry-After on a 429 when the provider gave none. */
const DEFAULT_RETRY_AFTER_SEC = 5;

/**
 * What the browser hears when the provider fails: busy → 429 with Retry-After; a refused
 * key → 503, like "not set up"; a 5xx, timeout, connection failure or unreadable reply → 502.
 */
function speechError(err: SpeechError): ApiError {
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
  // Who hears a clip: the model when the server runs live, else the speech service; none → browser mic.
  const listener = createListener({
    llm: d.cfg.llmMode === "live" ? d.llm : null,
    speech: d.speech,
    prompts: d.prompts,
  });

  r.post("/speech/transcribe", async (c) => {
    // Read the clip before any refusal: a reply sent mid-upload closes the socket, and the browser then
    // sees a network failure instead of the error it acts on (consent_required opens the consent prompt).
    // bodyLimits() caps it at 2 MB first.
    const buf = await c.req.arrayBuffer();
    if (!listener) throw unavailable();
    const q = TranscribeQuery.safeParse(c.req.query());
    if (!q.success) throw new ApiError(400, "invalid_query", "Invalid mode or lang.", "Check the request.");
    // A conversation chunk makes up to two upstream calls (original words + English, or the model).
    limits.speech(c, q.data.mode === "conversation" ? 2 : 1);
    const ctx: ListenContext = { lang: q.data.lang };
    if (q.data.mode === "conversation" && q.data.visitId) {
      const visit = d.repos.visits.get(q.data.visitId);
      if (!visit) throw notFound("Visit");
      assertCaptureAllowed(visit, "conversation");
      // Who she is and what was said last, so each voice keeps its role from clip to clip.
      const patient = d.repos.patients.get(visit.patientId);
      if (patient) ctx.patient = { ageYears: patient.ageYears, sex: patient.sex };
      ctx.recent = d.repos.segments.list(visit.id).slice(-10);
    }
    if (buf.byteLength < 1000)
      throw new ApiError(400, "empty_audio", "No audio received.", "Speak a little longer and try again.");
    if (buf.byteLength > MAX_AUDIO_BYTES)
      throw new ApiError(
        400,
        "audio_too_long",
        "Audio chunk is too long.",
        "Chunks must be under 30 seconds.",
      );
    const type = (c.req.header("content-type") ?? "audio/wav").split(";")[0]!.trim().toLowerCase();
    if (!WAV.has(type))
      throw new ApiError(415, "unsupported_audio", "Send 16 kHz WAV audio.", "The in-app mic sends WAV.");
    const audio = new Blob([buf], { type: "audio/wav" });
    const heard =
      q.data.mode === "dictation"
        ? listener.dictation(audio, ctx)
        : q.data.visitId
          ? listener.conversation(audio, ctx)
          : listener.answer(audio, ctx); // consent, a yes/no, a command: no visit, quickest first
    return c.json(await heard.catch(fail));
  });

  r.post("/speech/speak", async (c) => {
    if (!d.speech || !d.cfg.tts) throw unavailable();
    limits.speech(c);
    const { text, lang } = await body(c, z.object({ text: z.string().min(1).max(3000), lang: LangCode }));
    // One request can be up to 7 text-to-speech calls: count each part. The first unit was taken above.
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
