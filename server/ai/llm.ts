import { z } from "zod";
import type { Config } from "../config.ts";
import { log } from "../log.ts";

export class LlmUnusable extends Error {
  /** Each model's failure, in order ("api_429", "timeout", …): a listener maps them for the browser. */
  readonly kinds: readonly string[];
  constructor(message: string, kinds: readonly string[] = []) {
    super(message);
    this.kinds = kinds;
  }
}

/** A file sent with the prompt (a photo or a PDF), for the stages that read documents. */
type LlmImage = { mime: string; base64: string };

export type LlmCall = <S extends z.ZodType>(args: {
  system: string;
  user: string;
  schema: S;
  label: string;
  signal?: AbortSignal;
  /** Photos or PDFs to read, or WAV audio to hear, with the prompt. Sent inline, never logged. */
  images?: readonly LlmImage[];
}) => Promise<z.infer<S>>;

/**
 * The types Gemini reads inline: photos and PDFs and WAV audio, which the listening stages hear.
 * Anything else is rejected before a call.
 */
const LLM_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf", "audio/wav"]);

const API = "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * Latency budget of one stage call: the first model gets `firstMs`, each fallback
 * `fallbackMs`. The whole call also stops at LLM_TIMEOUT_MS, or when the caller's signal aborts.
 */
export type LlmBudget = { firstMs: number; fallbackMs: number };
const DEFAULT_BUDGET: LlmBudget = { firstMs: 4000, fallbackMs: 3000 };
/** Stages with a longer latency target in docs/ai-pipeline.md give the first model that target. */
const STAGE_BUDGETS: Record<string, LlmBudget> = {
  qa: { firstMs: 6000, fallbackMs: 3000 }, // "< 6 s for 2 min of talk"
  instructions: { firstMs: 5000, fallbackMs: 3000 }, // "< 5 s"
  // Reading a photo or a PDF takes longer than text. The whole call still stops at LLM_TIMEOUT_MS.
  read_upload: { firstMs: 15000, fallbackMs: 8000 },
  read_card: { firstMs: 12000, fallbackMs: 8000 },
  // A consultation clip (≤ 12 s) or a dictation clip (≤ 24 s), heard by the model. The caller also caps
  // the whole call, so the speech service still has time to answer if the model does not.
  // A first model that is busy answers in well under a second, so the next one may use the time left; the
  // listener's own deadline (8 s for a conversation clip, 5 s for dictation) ends the chain.
  listen: { firstMs: 6000, fallbackMs: 6000 },
  listen_dictation: { firstMs: 4500, fallbackMs: 4500 },
};

export function budgetFor(label: string): LlmBudget {
  return STAGE_BUDGETS[label] ?? DEFAULT_BUDGET;
}

/** Busy / missing model: try the next one. A 400 also moves on, once. Other errors are final. */
const RETRYABLE = new Set([404, 408, 429, 500, 502, 503, 504]);

/**
 * What a 400 objected to, or which quota a 429 ran out of: Google's error status, the request fields it names
 * and the quota's id ("…FreeTier" means the key has no billing), never message text.
 */
const BadRequest = z.object({
  error: z.object({
    status: z.string().optional(),
    details: z
      .array(
        z.object({
          fieldViolations: z.array(z.object({ field: z.string() })).optional(),
          violations: z.array(z.object({ quotaId: z.string().optional() })).optional(),
        }),
      )
      .optional(),
  }),
});

async function badRequestDetail(res: Response): Promise<Record<string, unknown>> {
  const parsed = BadRequest.safeParse(await res.json().catch(() => null));
  if (!parsed.success) return {};
  const details = parsed.data.error.details ?? [];
  const fields = details
    .flatMap((d) => d.fieldViolations ?? [])
    .map((v) => v.field.slice(0, 80))
    .slice(0, 3);
  const quotas = details
    .flatMap((d) => d.violations ?? [])
    .flatMap((v) => (v.quotaId ? [v.quotaId.slice(0, 80)] : []))
    .slice(0, 2);
  return {
    reason: parsed.data.error.status?.slice(0, 40),
    ...(fields.length ? { fields } : {}),
    ...(quotas.length ? { quotas } : {}),
  };
}

/** zod → the JSON Schema subset Gemini accepts for `responseJsonSchema`. */
function geminiSchema(schema: z.ZodType): unknown {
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

export function createLlm(
  cfg: Config,
  deps: { fetch?: typeof fetch; budgetFor?: (label: string) => LlmBudget } = {},
): LlmCall | null {
  if (!cfg.GEMINI_API_KEY) return null;
  const fetchFn: typeof fetch = deps.fetch ?? ((input, init) => fetch(input, init));
  const budgetOf = deps.budgetFor ?? budgetFor;
  return async ({ system, user, schema, label, signal, images = [] }) => {
    for (const img of images) {
      if (!LLM_IMAGE_MIMES.has(img.mime)) throw new LlmUnusable(`unsupported file type: ${img.mime}`);
    }
    const started = performance.now();
    const budget = budgetOf(label);
    const deadline = AbortSignal.any(
      [AbortSignal.timeout(cfg.LLM_TIMEOUT_MS), signal].filter((s): s is AbortSignal => Boolean(s)),
    );
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [
        {
          role: "user",
          parts: [
            { text: user },
            ...images.map((i) => ({ inlineData: { mimeType: i.mime, data: i.base64 } })),
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseJsonSchema: geminiSchema(schema),
        thinkingConfig: { thinkingLevel: cfg.LLM_THINKING },
      },
    });
    let lastKind = "other";
    const kinds: string[] = [];
    let skipped400 = false;
    for (const [i, model] of cfg.llmModels.entries()) {
      if (deadline.aborted) break;
      const t0 = performance.now();
      try {
        const res = await fetchFn(`${API}/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": cfg.GEMINI_API_KEY },
          body,
          signal: AbortSignal.any([
            deadline,
            AbortSignal.timeout(i === 0 ? budget.firstMs : budget.fallbackMs),
          ]),
        });
        if (!res.ok) {
          lastKind = `api_${res.status}`;
          kinds.push(lastKind);
          log("warn", "llm_model_failed", {
            label,
            model,
            kind: lastKind,
            ...(res.status === 400 || res.status === 429 ? await badRequestDetail(res) : {}),
            ms: Math.round(performance.now() - t0),
          });
          if (RETRYABLE.has(res.status)) continue;
          // One model may reject one setting (a thinking level, a schema keyword): try the next model
          // once. A second 400 means the request itself is wrong, so stop.
          if (res.status === 400 && !skipped400) {
            skipped400 = true;
            continue;
          }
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
          kinds.push(lastKind);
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
        const name = err instanceof DOMException ? err.name : "";
        lastKind = name === "TimeoutError" ? "timeout" : name === "AbortError" ? "aborted" : "connection";
        if (err instanceof SyntaxError) lastKind = "bad_json";
        kinds.push(lastKind);
        log("warn", "llm_model_failed", {
          label,
          model,
          kind: lastKind,
          ms: Math.round(performance.now() - t0),
        });
      }
    }
    log("warn", "llm_failed", { label, kind: lastKind, ms: Math.round(performance.now() - started) });
    throw new LlmUnusable(`no model answered: ${lastKind}`, kinds);
  };
}
