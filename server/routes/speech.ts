import { Hono } from "hono";
import { z } from "zod";
import { LangCode } from "../../shared/schemas/api.ts";
import { ApiError, body, createRateLimiter, type Deps } from "../http.ts";
import { SpeechError } from "../speech.ts";

/** Longest chunk the browser sends: ~30 s of 16 kHz mono 16-bit WAV is under 1 MB. */
const MAX_AUDIO_BYTES = 2_000_000;

const TranscribeQuery = z.object({
  mode: z.enum(["conversation", "dictation"]).default("conversation"),
  lang: LangCode.default("en-IN"),
});

function unavailable(): ApiError {
  return new ApiError(
    503,
    "speech_unavailable",
    "Cloud speech is not set up.",
    "Using the browser microphone instead. Set SPEECH_API_KEY for Indian-language speech.",
  );
}

export function speechRoutes(d: Deps) {
  const r = new Hono();
  const limit = createRateLimiter(120, 60_000);
  const guard = (ip: string | undefined) => {
    if (!limit(ip ?? "local"))
      throw new ApiError(
        429,
        "rate_limited",
        "Too many speech requests.",
        "Wait a few seconds and try again.",
      );
  };
  const fail = (err: unknown): never => {
    if (err instanceof SpeechError)
      throw new ApiError(
        500,
        "speech_failed",
        "The speech service did not answer.",
        "Try again, or type / dictate with Wispr Flow.",
        { upstream: err.status },
      );
    throw err;
  };

  r.post("/speech/transcribe", async (c) => {
    if (!d.speech) throw unavailable();
    guard(c.req.header("x-forwarded-for"));
    const q = TranscribeQuery.safeParse(c.req.query());
    if (!q.success) throw new ApiError(400, "invalid_query", "Invalid mode or lang.", "Check the request.");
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
    guard(c.req.header("x-forwarded-for"));
    const { text, lang } = await body(c, z.object({ text: z.string().min(1).max(3000), lang: LangCode }));
    const audios = await d.speech.speak(text, lang).catch(fail);
    return c.json({ audios, mime: "audio/wav" });
  });

  r.post("/speech/translate", async (c) => {
    if (!d.speech) throw unavailable();
    guard(c.req.header("x-forwarded-for"));
    const { text, from, to } = await body(
      c,
      z.object({ text: z.string().min(1).max(3000), from: LangCode, to: LangCode }),
    );
    return c.json({ text: await d.speech.translate(text, from, to).catch(fail) });
  });

  return r;
}
