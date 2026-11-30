import { z } from "zod";
import { BUILTIN_KEYS } from "./builtin-keys.ts";
import { LangCode } from "../shared/schemas/api.ts";

const onOff = z
  .enum(["on", "off", "true", "false", "1", "0", ""])
  .default("on")
  .transform((v) => v === "on" || v === "true" || v === "1" || v === "");

const Env = z.object({
  PORT: z.coerce.number().int().default(8080),
  HOST: z.string().default("0.0.0.0"),
  DATA_DIR: z.string().default("./data"),
  PUBLIC_URL: z.string().default(""),
  // Set automatically by Railway; used for share links when PUBLIC_URL is empty.
  RAILWAY_PUBLIC_DOMAIN: z.string().default(""),
  DEMO_MODE: onOff,
  LOG_LEVEL: z.string().default("info"),
  USE_BUILTIN_KEYS: onOff,
  // LLM (Google Gemini)
  LLM_MODE: z.enum(["live", "rules", "scripted", ""]).default(""),
  GEMINI_API_KEY: z.string().default(""),
  LLM_MODEL: z.string().default("gemini-3.5-flash-lite"),
  LLM_FALLBACK_MODELS: z.string().default("gemini-3.1-flash-lite,gemini-3.8-flash"),
  LLM_THINKING: z.enum(["minimal", "low", "medium", "high"]).default("low"),
  LLM_TIMEOUT_MS: z.coerce.number().int().default(20000),
  // Speech service: speech-to-text, translation, text-to-speech for Indian languages
  STT_PROVIDER: z.enum(["cloud", "browser", ""]).default(""),
  SPEECH_API_KEY: z.string().default(""),
  SPEECH_API_BASE: z.string().default("https://api.sarvam.ai"),
  SPEECH_TIMEOUT_MS: z.coerce.number().int().default(15000),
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
  const e = Env.parse(blanksRemoved);
  const builtin = e.USE_BUILTIN_KEYS;
  // The Gemini key is never built in: it comes from the environment (.env or host variables).
  const GEMINI_API_KEY = e.GEMINI_API_KEY;
  const SPEECH_API_KEY = e.SPEECH_API_KEY || (builtin ? BUILTIN_KEYS.SPEECH_API_KEY : "");
  const llmMode: "live" | "rules" | "scripted" = e.LLM_MODE || (GEMINI_API_KEY ? "live" : "rules");
  const sttProvider: "cloud" | "browser" = e.STT_PROVIDER || (SPEECH_API_KEY ? "cloud" : "browser");
  return Object.freeze({
    ...e,
    GEMINI_API_KEY,
    SPEECH_API_KEY,
    llmMode,
    sttProvider,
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
