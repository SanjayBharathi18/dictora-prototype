import { z } from "zod";
import type { Config } from "../config.ts";
import { log } from "../log.ts";

export class LlmUnusable extends Error {}

export type LlmCall = <S extends z.ZodType>(args: {
  system: string;
  user: string;
  schema: S;
  label: string;
  signal?: AbortSignal;
}) => Promise<z.infer<S>>;

const API = "https://generativelanguage.googleapis.com/v1beta/models";
/** One model gets at most this long; the rest of the budget goes to the fallbacks. */
const PER_MODEL_MS = 10_000;
/** Busy / missing model: try the next one. Other errors are final. */
const RETRYABLE = new Set([404, 408, 429, 500, 502, 503, 504]);

/** zod → the JSON Schema subset Gemini accepts for `responseJsonSchema`. */
export function geminiSchema(schema: z.ZodType): unknown {
  const js = z.toJSONSchema(schema, { io: "output", unrepresentable: "any" }) as Record<string, unknown>;
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) if (k !== "$schema" && k !== "id") out[k] = strip(x);
      return out;
    }
    return v;
  };
  return strip(js);
}

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
};

export function createLlm(cfg: Config): LlmCall | null {
  if (!cfg.GEMINI_API_KEY) return null;
  return async ({ system, user, schema, label, signal }) => {
    const started = performance.now();
    const deadline = AbortSignal.any(
      [AbortSignal.timeout(cfg.LLM_TIMEOUT_MS), signal].filter((s): s is AbortSignal => Boolean(s)),
    );
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseJsonSchema: geminiSchema(schema),
        thinkingConfig: { thinkingLevel: cfg.LLM_THINKING },
      },
    });
    let lastKind = "other";
    for (const model of cfg.llmModels) {
      if (deadline.aborted) break;
      const t0 = performance.now();
      try {
        const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": cfg.GEMINI_API_KEY },
          body,
          signal: AbortSignal.any([deadline, AbortSignal.timeout(PER_MODEL_MS)]),
        });
        if (!res.ok) {
          lastKind = `api_${res.status}`;
          log("warn", "llm_model_failed", {
            label,
            model,
            kind: lastKind,
            ms: Math.round(performance.now() - t0),
          });
          if (RETRYABLE.has(res.status)) continue;
          break;
        }
        const j = (await res.json()) as GeminiResponse;
        const cand = j.candidates?.[0];
        const text = (cand?.content?.parts ?? [])
          .filter((p) => !p.thought && typeof p.text === "string")
          .map((p) => p.text)
          .join("");
        const parsed = text ? schema.safeParse(JSON.parse(text)) : null;
        if (!parsed?.success) {
          lastKind = j.promptFeedback?.blockReason ? "blocked" : `unusable_${cand?.finishReason ?? "empty"}`;
          log("warn", "llm_model_failed", {
            label,
            model,
            kind: lastKind,
            ms: Math.round(performance.now() - t0),
          });
          continue;
        }
        log("info", "llm_call", {
          label,
          model,
          ms: Math.round(performance.now() - started),
          inTokens: j.usageMetadata?.promptTokenCount ?? null,
          outTokens: j.usageMetadata?.candidatesTokenCount ?? null,
        });
        return parsed.data as z.infer<typeof schema>;
      } catch (err) {
        lastKind = err instanceof DOMException && err.name === "TimeoutError" ? "timeout" : "connection";
        if (err instanceof SyntaxError) lastKind = "bad_json";
        log("warn", "llm_model_failed", {
          label,
          model,
          kind: lastKind,
          ms: Math.round(performance.now() - t0),
        });
      }
    }
    log("warn", "llm_failed", { label, kind: lastKind, ms: Math.round(performance.now() - started) });
    throw new LlmUnusable(`no model answered: ${lastKind}`);
  };
}
