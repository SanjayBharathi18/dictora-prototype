import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { createSpeech, SpeechError } from "./speech.ts";

/* BUG-097: provider errors keep their meaning. A fake fetch per test; the real provider is never called. */

globalThis.fetch = (() => {
  throw new Error("tests must not use the network");
}) as typeof fetch;

type Answer = Response | "hang";

function scripted(...answers: Answer[]) {
  let calls = 0;
  const fn = (async (_url: string | URL | Request, init?: RequestInit) => {
    const a = answers[Math.min(calls, answers.length - 1)]!;
    calls++;
    if (a !== "hang") return a.clone();
    // Rejects on abort, like a real fetch. AbortSignal.timeout() timers don't keep the process
    // alive (an open socket would), so hold a timer until the abort.
    const signal = init!.signal!;
    return new Promise<Response>((_, reject) => {
      const socket = setInterval(() => {}, 1000);
      const abort = () => {
        clearInterval(socket);
        reject(signal.reason);
      };
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    });
  }) as typeof fetch;
  return { fn, calls: () => calls };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

function speechWith(f: { fn: typeof fetch }, env: Record<string, string> = {}) {
  const cfg = loadConfig({ SPEECH_API_KEY: ["test", "only"].join("-"), ...env } as NodeJS.ProcessEnv);
  const s = createSpeech(cfg, { fetch: f.fn, retryDelayMs: 1 });
  assert.ok(s);
  return s;
}

const wav = () => new Blob([new Uint8Array(2000)], { type: "audio/wav" });

async function failure(p: Promise<unknown>): Promise<SpeechError> {
  try {
    await p;
  } catch (err) {
    assert.ok(err instanceof SpeechError, `expected a SpeechError, got ${String(err)}`);
    return err;
  }
  assert.fail("expected the call to fail");
}

test("BUG-097: provider 429 is 'busy' and keeps its Retry-After; no retry", async () => {
  const f = scripted(json({ error: "rate" }, 429, { "retry-after": "7" }));
  const err = await failure(speechWith(f).translate("Take one tablet.", "en-IN", "hi-IN"));
  assert.equal(err.kind, "busy");
  assert.equal(err.status, 429);
  assert.equal(err.retryAfterSec, 7);
  assert.equal(f.calls(), 1);
});

test("BUG-097: 401 and 403 mean the key was refused; no retry", async () => {
  for (const code of [401, 403]) {
    const f = scripted(json({ error: "auth" }, code));
    const err = await failure(speechWith(f).speak("नमस्ते।", "hi-IN"));
    assert.equal(err.kind, "auth");
    assert.equal(err.status, code);
    assert.equal(f.calls(), 1);
  }
});

test("BUG-097: one retry on a 5xx", async () => {
  const f = scripted(json({ error: "down" }, 503), json({ translated_text: "एक गोली लें।" }));
  assert.equal(await speechWith(f).translate("Take one tablet.", "en-IN", "hi-IN"), "एक गोली लें।");
  assert.equal(f.calls(), 2);
});

test("BUG-097: a second 5xx is an upstream failure", async () => {
  const f = scripted(json({}, 500), json({}, 502), json({ translated_text: "never" }));
  const err = await failure(speechWith(f).translate("Take one tablet.", "en-IN", "hi-IN"));
  assert.equal(err.kind, "upstream");
  assert.equal(err.status, 502);
  assert.equal(f.calls(), 2, "retried once, not more");
});

test("BUG-097: a non-JSON body is a bad response, not a SyntaxError", async () => {
  const f = scripted(new Response("<html>gateway</html>", { status: 200 }));
  const err = await failure(speechWith(f).transcribe(wav(), "dictation", "en-IN"));
  assert.equal(err.kind, "bad_response");
});

test("BUG-097: a reply of the wrong shape is a bad response", async () => {
  const stt = scripted(json({ transcript: 42 }));
  assert.equal((await failure(speechWith(stt).transcribe(wav(), "dictation", "en-IN"))).kind, "bad_response");
  const tts = scripted(json({ audios: "UklGRg==" }));
  assert.equal((await failure(speechWith(tts).speak("Hello.", "en-IN"))).kind, "bad_response");
});

test("BUG-097: a provider that never answers times out; no retry", async () => {
  const f = scripted("hang");
  const t0 = performance.now();
  const err = await failure(
    speechWith(f, { SPEECH_TIMEOUT_MS: "50" }).translate("Take one tablet.", "en-IN", "hi-IN"),
  );
  assert.equal(err.kind, "timeout");
  assert.equal(err.status, null);
  assert.ok(performance.now() - t0 < 1000);
  assert.equal(f.calls(), 1);
});

test("BUG-097: a valid conversation reply still gives both lines", async () => {
  const fn = (async (url: string | URL | Request) =>
    String(url).endsWith("/speech-to-text")
      ? json({ transcript: " बुखार है ", language_code: "hi-IN" })
      : json({ transcript: "I have fever", language_code: "hi-IN" })) as typeof fetch;
  const t = await speechWith({ fn }).transcribe(wav(), "conversation", "hi-IN");
  assert.deepEqual(t, { text: "बुखार है", english: "I have fever", lang: "hi-IN" });
});

/* BUG-095: models and the voice are pinned when set in env; unset, nothing extra is sent. */
function recording() {
  const seen: { path: string; fields: Record<string, string> }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname.slice(1);
    const fields: Record<string, string> = {};
    if (init?.body instanceof FormData) {
      for (const [k, v] of init.body.entries()) if (typeof v === "string") fields[k] = v;
    } else if (typeof init?.body === "string") {
      for (const [k, v] of Object.entries(JSON.parse(init.body) as Record<string, unknown>))
        if (k !== "text" && k !== "input") fields[k] = String(v);
    }
    seen.push({ path, fields });
    if (path === "text-to-speech") return json({ audios: ["UklGRg=="] });
    if (path === "translate") return json({ translated_text: "x" });
    return json({ transcript: "namaste", language_code: "hi-IN" });
  }) as typeof fetch;
  return { fn, seen };
}

async function everyCall(s: ReturnType<typeof speechWith>) {
  await s.transcribe(wav(), "conversation", "hi-IN");
  await s.transcribe(wav(), "dictation", "en-IN");
  await s.translate("Take rest.", "en-IN", "hi-IN");
  await s.speak("Aaram karein.", "hi-IN");
}

test("BUG-095: unset pins send no model or speaker (the provider's defaults, as before)", async () => {
  const r = recording();
  await everyCall(speechWith(r));
  for (const c of r.seen) assert.ok(!("model" in c.fields) && !("speaker" in c.fields), JSON.stringify(c));
  assert.deepEqual(r.seen.find((c) => c.path === "speech-to-text")?.fields, { language_code: "unknown" });
});

test("BUG-095: set pins go to the call they name", async () => {
  const r = recording();
  await everyCall(
    speechWith(r, {
      SPEECH_STT_MODEL: "stt-pin",
      SPEECH_STT_TRANSLATE_MODEL: " stt-en-pin ",
      SPEECH_TRANSLATE_MODEL: "translate-pin",
      SPEECH_TTS_MODEL: "tts-pin",
      SPEECH_TTS_SPEAKER: "voice-pin",
    }),
  );
  const models = (path: string) => [
    ...new Set(r.seen.filter((c) => c.path === path).map((c) => c.fields["model"])),
  ];
  assert.deepEqual(models("speech-to-text"), ["stt-pin"]);
  assert.deepEqual(models("speech-to-text-translate"), ["stt-en-pin"], "trimmed; both modes");
  assert.deepEqual(models("translate"), ["translate-pin"]);
  assert.deepEqual(models("text-to-speech"), ["tts-pin"]);
  assert.equal(r.seen.find((c) => c.path === "text-to-speech")?.fields["speaker"], "voice-pin");
  assert.equal(r.seen.find((c) => c.path === "text-to-speech")?.fields["language_code"], "hi-IN");
});
