import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import type { Config } from "./config.ts";
import type { Repos } from "./db/repos.ts";
import type { LlmCall } from "./ai/llm.ts";
import type { PromptName } from "./ai/prompts.ts";
import type { Speech } from "./speech.ts";

export type Deps = {
  cfg: Config;
  repos: Repos;
  llm: LlmCall | null;
  speech: Speech | null;
  prompts: Record<PromptName, string>;
};

export class ApiError extends HTTPException {
  readonly code: string;
  readonly hint: string;
  readonly extra: Record<string, unknown>;
  constructor(
    status: 400 | 404 | 409 | 422 | 429 | 500 | 503,
    code: string,
    message: string,
    hint: string,
    extra: Record<string, unknown> = {},
  ) {
    super(status, { message });
    this.code = code;
    this.hint = hint;
    this.extra = extra;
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

export function notFound(what: string): ApiError {
  return new ApiError(404, "not_found", `${what} not found.`, "Go back to the queue and open it again.");
}

export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const now = Date.now();
    const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    list.push(now);
    hits.set(key, list);
    return list.length <= limit;
  };
}
