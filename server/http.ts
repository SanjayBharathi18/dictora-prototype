import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import { LangCode } from "../shared/schemas/api.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db/connection.ts";
import type { Repos } from "./db/repos.ts";
import type { LlmCall } from "./ai/llm.ts";
import type { PromptName } from "./ai/prompts.ts";
import type { Speech } from "./speech.ts";

export type Deps = {
  cfg: Config;
  /** The database itself: a feature builds its own repo factory from it (CH-09 scaffold). */
  db: Db;
  repos: Repos;
  llm: LlmCall | null;
  speech: Speech | null;
  prompts: Record<PromptName, string>;
};

export class ApiError extends HTTPException {
  readonly code: string;
  readonly hint: string;
  readonly extra: Record<string, unknown>;
  /** Response headers sent with the error, e.g. Retry-After on a 429 (BUG-097). */
  readonly headers: Record<string, string>;
  constructor(
    status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 423 | 429 | 500 | 502 | 503,
    code: string,
    message: string,
    hint: string,
    extra: Record<string, unknown> = {},
    headers: Record<string, string> = {},
  ) {
    super(status, { message });
    this.code = code;
    this.hint = hint;
    this.extra = extra;
    this.headers = headers;
  }
}

export async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  let json: unknown;
  try {
    json = await c.req.json();
  } catch {
    throw new ApiError(400, "bad_json", "Request body is not valid JSON.", "Send a JSON body.");
  }
  const r = schema.safeParse(json);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new ApiError(
      400,
      "invalid_body",
      `Invalid field ${first?.path.join(".") || "(body)"}: ${first?.message ?? "invalid"}`,
      "Check the highlighted field and try again.",
    );
  }
  return r.data;
}

/** `?lang=`: a known language, else 400. When it is missing or empty, the fallback if there is one. */
export function queryLang(c: Context, fallback?: () => LangCode): LangCode {
  const q = c.req.query("lang");
  if (!q && fallback) return fallback();
  const lang = LangCode.safeParse(q);
  if (!lang.success)
    throw new ApiError(400, "invalid_query", "Unknown language.", "Pick a language from the list.");
  return lang.data;
}

/**
 * A signal for a route's outbound calls: aborts when the client goes away or after `ms`, whichever
 * comes first, so a slow provider can't hold the request past the client's own timeout (BUG-098).
 */
export function deadline(c: Context, ms: number): AbortSignal {
  return AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(ms)]);
}

export function notFound(what: string): ApiError {
  return new ApiError(404, "not_found", `${what} not found.`, "Go back to the queue and open it again.");
}

/**
 * A sliding-window limiter. `units` lets one request count as several upstream calls. Keys that went
 * quiet are swept once per window, so the map can't grow without bound (BUG-083).
 */
export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  let swept = now();
  const allow = (key: string, units = 1): boolean => {
    const t = now();
    if (t - swept >= windowMs) {
      for (const [k, list] of hits) if (t - (list.at(-1) ?? 0) >= windowMs) hits.delete(k);
      swept = t;
    }
    const list = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
    const ok = list.length + units <= limit;
    if (ok) for (let i = 0; i < units; i++) list.push(t);
    if (list.length) hits.set(key, list);
    else hits.delete(key);
    return ok;
  };
  return Object.assign(allow, {
    /** Keys held right now (for tests). */
    size: () => hits.size,
  });
}
