// Shared prototype key for the speech service, committed on purpose by the project
// owner so that a fresh clone or fork has Indian-language speech with no setup.
//
// The Gemini key is NOT built in: set GEMINI_API_KEY in .env (see .env.example).
// Without it the app still starts and runs in Rules mode.
//
// - Environment variables always win over this value.
// - USE_BUILTIN_KEYS=off ignores it: the app then uses the browser microphone,
//   exactly as with no keys at all.
// - Server-side only. Never import this file from src/ (the browser).
// - Rotate or delete this key after judging.
export const BUILTIN_KEYS = {
  SPEECH_API_KEY: "sk_hmgzq7rm_4GHeuxeSPOEf4KJOmRbgVwIJ",
} as const;
