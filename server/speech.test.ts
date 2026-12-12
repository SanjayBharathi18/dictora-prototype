import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { chunk, createSpeech } from "./speech.ts";

/** Captures outbound requests; the fake key never leaves the process. */
function withFetch(reply: unknown) {
  const calls: { url: string; body: unknown }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({
      url: String(url),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
    });
    return new Response(JSON.stringify(reply), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { calls, restore: () => (globalThis.fetch = real) };
}

const speech = () => {
  const cfg = loadConfig({ SPEECH_API_KEY: ["test", "only"].join("-"), LOG_LEVEL: "error" });
  const s = createSpeech(cfg);
  assert.ok(s);
  return s;
};

test("BUG-065: text-to-speech sends the language as language_code", async () => {
  const f = withFetch({ audios: ["UklGRg=="] });
  try {
    const out = await speech().speak("नमस्ते। दवा दिन में दो बार लें।", "hi-IN");
    assert.deepEqual(out, ["UklGRg=="]);
    assert.equal(f.calls.length, 1);
    assert.match(f.calls[0]!.url, /\/text-to-speech$/);
    assert.deepEqual(f.calls[0]!.body, { text: "नमस्ते। दवा दिन में दो बार लें।", language_code: "hi-IN" });
  } finally {
    f.restore();
  }
});

test("translate sends input with source and target language codes", async () => {
  const f = withFetch({ translated_text: "Take it twice a day." });
  try {
    const out = await speech().translate("दिन में दो बार लें।", "hi-IN", "en-IN");
    assert.equal(out, "Take it twice a day.");
    assert.deepEqual(f.calls[0]!.body, {
      input: "दिन में दो बार लें।",
      source_language_code: "hi-IN",
      target_language_code: "en-IN",
    });
  } finally {
    f.restore();
  }
});

test("chunk keeps every piece under the limit", () => {
  const text = "One. Two two. Three three three. ".repeat(40);
  for (const part of chunk(text, 100)) assert.ok(part.length <= 100);
});
