import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { loadConfig } from "../config.ts";
import { logged } from "../test/kit.ts";
import { budgetFor, createLlm, LlmUnusable, type LlmBudget } from "./llm.ts";

/* Fake Gemini: no network, no key. Each test says how every model answers. */

globalThis.fetch = (() => {
  throw new Error("tests must not use the network");
}) as typeof fetch;

const Out = z.object({ ok: z.boolean() });

function geminiJson(obj: unknown): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, finishReason: "STOP" }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function status(code: number, body: unknown = { error: { code, status: "INVALID_ARGUMENT" } }): Response {
  return new Response(JSON.stringify(body), {
    status: code,
    headers: { "content-type": "application/json" },
  });
}

/**
 * Never answers; rejects when its signal aborts, like a real fetch. AbortSignal.timeout() timers
 * don't keep the process alive (an open socket would), so hold a timer until the abort.
 */
function hang(signal: AbortSignal): Promise<Response> {
  return new Promise((_, reject) => {
    const socket = setInterval(() => {}, 1000);
    const abort = () => {
      clearInterval(socket);
      reject(signal.reason);
    };
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}

function fakeFetch(answer: (model: string, signal: AbortSignal) => Promise<Response> | Response) {
  const models: string[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    const model = decodeURIComponent(/models\/([^:]+):generateContent/.exec(String(url))![1]!);
    models.push(model);
    return answer(model, init!.signal!);
  }) as typeof fetch;
  return { fn, models };
}

function llmWith(
  f: ReturnType<typeof fakeFetch>,
  env: Record<string, string> = {},
  budget: LlmBudget = { firstMs: 4000, fallbackMs: 3000 },
) {
  const cfg = loadConfig({
    GEMINI_API_KEY: ["test", "only"].join("-"),
    LLM_MODEL: "m1",
    LLM_FALLBACK_MODELS: "m2,m3",
    ...env,
  } as NodeJS.ProcessEnv);
  const llm = createLlm(cfg, { fetch: f.fn, budgetFor: () => budget });
  assert.ok(llm);
  return llm;
}

const ask = (llm: NonNullable<ReturnType<typeof createLlm>>, signal?: AbortSignal) =>
  llm({ system: "s", user: "u", schema: Out, label: "plan", signal });

test("a 400 from the first model moves on to the next model", async () => {
  const f = fakeFetch((m) => (m === "m1" ? status(400) : geminiJson({ ok: true })));
  assert.deepEqual(await ask(llmWith(f)), { ok: true });
  assert.deepEqual(f.models, ["m1", "m2"]);
});

test("a 400 skips to the next model only once", async () => {
  const f = fakeFetch((m) => (m === "m3" ? geminiJson({ ok: true }) : status(400)));
  await assert.rejects(ask(llmWith(f)), LlmUnusable);
  assert.deepEqual(f.models, ["m1", "m2"], "a second 400 means the request itself is wrong");
});

test("a refused key still stops the chain at once", async () => {
  const f = fakeFetch(() => status(403));
  await assert.rejects(ask(llmWith(f)), LlmUnusable);
  assert.deepEqual(f.models, ["m1"]);
});

test("busy or missing models are all tried before giving up", async () => {
  const f = fakeFetch((m) => status(m === "m2" ? 404 : 503));
  await assert.rejects(ask(llmWith(f)), LlmUnusable);
  assert.deepEqual(f.models, ["m1", "m2", "m3"]);
});

test("a failure carries each model's reason, and a used-up quota is named in the log", async () => {
  const quota = {
    error: {
      code: 429,
      status: "RESOURCE_EXHAUSTED",
      message: "You exceeded your current quota for project 123",
      details: [{ violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }],
    },
  };
  const f = fakeFetch((m) => (m === "m3" ? status(503) : status(429, quota)));
  const { out, lines } = await logged(() => ask(llmWith(f)).catch((e: unknown) => e));
  assert.ok(out instanceof LlmUnusable);
  assert.deepEqual(out.kinds, ["api_429", "api_429", "api_503"]);
  const failed = lines.map((l) => JSON.parse(l)).filter((l) => l.msg === "llm_model_failed");
  assert.deepEqual(failed[0].quotas, ["GenerateRequestsPerMinutePerProjectPerModel-FreeTier"]);
  assert.equal(failed[0].reason, "RESOURCE_EXHAUSTED");
  assert.ok(!lines.join("\n").includes("project 123"), "never Google's message text");
  assert.equal(failed[2].quotas, undefined, "a 503 has no quota to name");
});

test("the first model gets about 4 s, each fallback about 3 s", () => {
  for (const stage of ["findings", "diagnosis", "plan", "quick_add"]) {
    assert.deepEqual(budgetFor(stage), { firstMs: 4000, fallbackMs: 3000 }, stage);
  }
  // Stages with a longer documented target (docs/ai-pipeline.md) start a little higher.
  assert.equal(budgetFor("qa").fallbackMs, 3000);
  assert.ok(budgetFor("qa").firstMs <= 6000);
  assert.ok(budgetFor("instructions").firstMs <= 5000);
});

test("a slow first model is cut at its budget and the fallback answers", async () => {
  const f = fakeFetch((m, signal) => (m === "m1" ? hang(signal) : geminiJson({ ok: true })));
  const t0 = performance.now();
  const out = await ask(llmWith(f, { LLM_TIMEOUT_MS: "5000" }, { firstMs: 60, fallbackMs: 40 }));
  assert.deepEqual(out, { ok: true });
  assert.deepEqual(f.models, ["m1", "m2"]);
  assert.ok(performance.now() - t0 < 1000, "cut by the 60 ms budget, not the 5 s total");
});

test("the whole call never runs past LLM_TIMEOUT_MS", async () => {
  const f = fakeFetch((_m, signal) => hang(signal));
  const t0 = performance.now();
  await assert.rejects(
    ask(llmWith(f, { LLM_TIMEOUT_MS: "100" }, { firstMs: 70, fallbackMs: 70 })),
    LlmUnusable,
  );
  const ms = performance.now() - t0;
  assert.ok(ms < 600, `took ${ms} ms`);
  assert.deepEqual(f.models, ["m1", "m2"], "m3 never starts once the total budget is spent");
});

test("the caller's signal stops the chain", async () => {
  const f = fakeFetch((_m, signal) => hang(signal));
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 30);
  const t0 = performance.now();
  await assert.rejects(ask(llmWith(f), ac.signal), LlmUnusable);
  assert.ok(performance.now() - t0 < 1000);
  assert.deepEqual(f.models, ["m1"]);
});

test("photos and PDFs go inline after the prompt, with a longer budget", async () => {
  let sent: unknown = null;
  const f = fakeFetch(() => geminiJson({ ok: true }));
  const spy = (async (url: string | URL | Request, init?: RequestInit) => {
    sent = JSON.parse(String(init!.body));
    return f.fn(url, init);
  }) as typeof fetch;
  const cfg = loadConfig({
    GEMINI_API_KEY: ["test", "only"].join("-"),
    LLM_MODEL: "m1",
  } as NodeJS.ProcessEnv);
  const llm = createLlm(cfg, { fetch: spy });
  assert.ok(llm);
  const out = await llm({
    system: "s",
    user: "read this",
    schema: Out,
    label: "read_upload",
    images: [{ mime: "image/jpeg", base64: "AAAA" }],
  });
  assert.deepEqual(out, { ok: true });
  const parts = (sent as { contents: { parts: unknown[] }[] }).contents[0]!.parts;
  assert.deepEqual(parts, [{ text: "read this" }, { inlineData: { mimeType: "image/jpeg", data: "AAAA" } }]);
  assert.ok(budgetFor("read_upload").firstMs > budgetFor("plan").firstMs);
});

test("an unsupported file type is refused before any call", async () => {
  const f = fakeFetch(() => geminiJson({ ok: true }));
  const llm = llmWith(f);
  await assert.rejects(
    llm({
      system: "s",
      user: "u",
      schema: Out,
      label: "read_upload",
      images: [{ mime: "image/gif", base64: "R0lG" }],
    }),
    LlmUnusable,
  );
  assert.deepEqual(f.models, []);
});
