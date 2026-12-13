import { z } from "zod";
import { LangCode } from "../shared/schemas/api.ts";

/** Env values are trimmed and lower-cased before checking, so `DEMO_MODE=ON` works. */
const lower = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), schema);

const onOff = lower(
  z
    .enum(["on", "off", "true", "false", "yes", "no", "1", "0", ""])
    .default("on")
    .transform((v) => v === "on" || v === "true" || v === "yes" || v === "1" || v === ""),
);

const Env = z.object({
  PORT: z.coerce.number().int().default(8080),
  HOST: z.string().default("0.0.0.0"),
  DATA_DIR: z.string().default("./data"),
  PUBLIC_URL: z.string().default(""),
  // Set automatically by Railway; used for share links when PUBLIC_URL is empty.
  RAILWAY_PUBLIC_DOMAIN: z.string().default(""),
  DEMO_MODE: onOff,
  // Needed on hosted deployments to reset the demo data. Empty there = reset is disabled.
  DEMO_ADMIN_CODE: z.string().default(""),
  LOG_LEVEL: z.string().default("info"),
  // Which proxy header names the client for rate limits. Default: "railway" on Railway, else "off".
  TRUST_PROXY: lower(z.enum(["railway", "on", "off", ""]).default("")),
  // Per-client limits on the paid routes, in upstream calls a minute. A venue's Wi-Fi puts every visitor
  // behind one address, and a heard conversation clip counts 2, so the defaults leave room for a full room.
  RATE_AI_PER_MIN: z.coerce.number().int().min(1).default(120),
  RATE_SPEECH_PER_MIN: z.coerce.number().int().min(1).default(600),
  // Deprecated: the committed speech key was removed. Accepted and ignored, with a warning.
  USE_BUILTIN_KEYS: z.string().optional(),
  // LLM (Google Gemini)
  LLM_MODE: lower(z.enum(["live", "rules", ""]).default("")),
  GEMINI_API_KEY: z.string().default(""),
  LLM_MODEL: z.string().default("gemini-3.5-flash-lite"),
  LLM_FALLBACK_MODELS: z.string().default("gemini-3.1-flash-lite,gemini-3.8-flash"),
  LLM_THINKING: lower(z.enum(["minimal", "low", "medium", "high"]).default("low")),
  LLM_TIMEOUT_MS: z.coerce.number().int().default(20000),
  // Speech service: speech-to-text, translation, text-to-speech for Indian languages
  STT_PROVIDER: lower(z.enum(["cloud", "browser", ""]).default("")),
  SPEECH_API_KEY: z.string().default(""),
  SPEECH_API_BASE: z.string().default("https://api.sarvam.ai"),
  SPEECH_TIMEOUT_MS: z.coerce.number().int().default(15000),
  // Pins for the provider's models and voice, so a provider default change can't silently change
  // transcripts or the voice. Empty = not sent: the provider's default, as before.
  SPEECH_STT_MODEL: z.string().trim().default(""),
  SPEECH_STT_TRANSLATE_MODEL: z.string().trim().default(""),
  SPEECH_TRANSLATE_MODEL: z.string().trim().default(""),
  SPEECH_TTS_MODEL: z.string().trim().default(""),
  SPEECH_TTS_SPEAKER: z.string().trim().default(""),
  TTS: onOff,
  DEFAULT_PATIENT_LANGUAGE: LangCode.default("hi-IN"),
  // Printed header (fictional demo values)
  CLINIC_NAME: z.string().default("City District Hospital"),
  CLINIC_ADDRESS: z.string().default("MG Road, Bengaluru"),
  CLINIC_PHONE: z.string().default("080-0000 0000"),
  CLINIC_DEPARTMENT: z.string().default("OPD 3 - General Medicine"),
  DOCTOR_NAME: z.string().default("Dr Ananya Rao"),
  DOCTOR_QUALIFICATION: z.string().default("MBBS, MD (General Medicine)"),
  DOCTOR_REG_NO: z.string().default("KMC 12345"),
  DOCTOR_SPECIALTY: z.string().default("General Medicine"),
  BASELINE_CONSULT_SEC: z.coerce.number().int().default(240),
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const blanksRemoved = Object.fromEntries(
    Object.entries(env).filter(([, v]) => v !== undefined && v !== ""),
  );
  // The scripted mode was removed. It already filed like rules, so an old .env that asks for it still
  // starts, in rules mode, and the value is reported.
  const scripted = blanksRemoved.LLM_MODE?.trim().toLowerCase() === "scripted";
  const e = Env.parse(scripted ? { ...blanksRemoved, LLM_MODE: "rules" } : blanksRemoved);
  // Keys only come from the environment (.env or host variables). No key lives in git.
  const GEMINI_API_KEY = e.GEMINI_API_KEY;
  const SPEECH_API_KEY = e.SPEECH_API_KEY;
  const deprecated = [
    ...(e.USE_BUILTIN_KEYS === undefined ? [] : ["USE_BUILTIN_KEYS"]),
    ...(scripted ? ["LLM_MODE"] : []),
  ];
  const llmMode: "live" | "rules" = e.LLM_MODE || (GEMINI_API_KEY ? "live" : "rules");
  // The in-app mic records for the server when something there can hear it: the speech service, or the model
  // when the server runs live (it hears the audio itself). Else the browser's recognizer.
  const sttProvider: "cloud" | "browser" =
    e.STT_PROVIDER || (SPEECH_API_KEY || (llmMode === "live" && GEMINI_API_KEY) ? "cloud" : "browser");
  return Object.freeze({
    ...e,
    GEMINI_API_KEY,
    SPEECH_API_KEY,
    llmMode,
    sttProvider,
    deprecated,
    trustProxy: (e.TRUST_PROXY || (e.RAILWAY_PUBLIC_DOMAIN ? "railway" : "off")) as "railway" | "on" | "off",
    /** A public deployment (PUBLIC_URL or Railway's domain): shared by many people at once. */
    hosted: Boolean(e.PUBLIC_URL || e.RAILWAY_PUBLIC_DOMAIN),
    speechApi: Boolean(SPEECH_API_KEY),
    tts: Boolean(SPEECH_API_KEY) && e.TTS,
    llmModels: [e.LLM_MODEL, ...e.LLM_FALLBACK_MODELS.split(",")]
      .map((m) => m.trim())
      .filter((m, i, all) => m && all.indexOf(m) === i),
    publicUrl:
      e.PUBLIC_URL ||
      (e.RAILWAY_PUBLIC_DOMAIN ? `https://${e.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${e.PORT}`),
  });
}
