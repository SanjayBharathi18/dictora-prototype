import { serve } from "@hono/node-server";
import { fileURLToPath } from "node:url";
import { relative } from "node:path";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createLlm } from "./ai/llm.ts";
import { createSpeech } from "./speech.ts";
import { createApp } from "./app.ts";
import { log, setLogLevel } from "./log.ts";

const cfg = loadConfig();
setLogLevel(cfg.LOG_LEVEL);
const DEPRECATED_HINT: Record<string, string> = {
  USE_BUILTIN_KEYS:
    "Ignored. The built-in speech key was removed: set SPEECH_API_KEY in .env or the host variables.",
  LLM_MODE: "The scripted mode was removed: running in rules mode. Set LLM_MODE to live, rules or nothing.",
};
for (const name of cfg.deprecated) log("warn", "config_deprecated", { name, hint: DEPRECATED_HINT[name] });
const db = openDb(cfg.DATA_DIR);
const repos = createRepos(db);
let ready = false;

const seeded = cfg.DEMO_MODE ? seedIfEmpty({ cfg, db, repos }) : null;
const prompts = loadPrompts();
const llm = createLlm(cfg);
const speech = createSpeech(cfg);
const distDir = relative(process.cwd(), fileURLToPath(new URL("../dist/", import.meta.url))) || ".";

const app = createApp({ cfg, db, repos, llm, speech, prompts }, { distDir, ready: () => ready });
const server = serve({ fetch: app.fetch, port: cfg.PORT, hostname: cfg.HOST }, (info) => {
  ready = true;
  log("info", "started", {
    port: info.port,
    llmMode: cfg.llmMode,
    models: cfg.llmMode === "live" ? cfg.llmModels : null,
    stt: cfg.sttProvider,
    tts: cfg.tts,
    demo: cfg.DEMO_MODE,
    seeded,
    hasLlmKey: Boolean(cfg.GEMINI_API_KEY),
    hasSpeechKey: Boolean(cfg.SPEECH_API_KEY),
  });
});

function shutdown(signal: string) {
  log("info", "shutdown", { signal });
  ready = false;
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
