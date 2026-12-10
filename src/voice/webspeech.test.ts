import { test } from "node:test";
import assert from "node:assert/strict";

// A fake Web Speech recognizer: each start() ends with the error the test chooses.
let starts = 0;
let nextError: string | null = null;
class FakeRec {
  onresult: unknown = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: unknown = null;
  start() {
    starts++;
    setTimeout(() => {
      if (nextError) this.onerror?.({ error: nextError });
      this.onend?.();
    }, 1);
  }
  stop() {}
  abort() {}
}
(globalThis as unknown as { window: unknown }).window = { SpeechRecognition: FakeRec };
const { createRecognizer } = await import("./webspeech.ts");

const run = (error: string | null) =>
  new Promise<{ starts: number; errors: string[] }>((resolve) => {
    starts = 0;
    nextError = error;
    const errors: string[] = [];
    const r = createRecognizer("en-IN", true, {
      onError: (code) => errors.push(code),
      onEnd: () => resolve({ starts, errors }),
    });
    r.start();
  });

test("BUG-047: a network error stops the mic once, with one error, no restart loop", async () => {
  assert.deepEqual(await run("network"), { starts: 1, errors: ["network"] });
});

test("BUG-047: no microphone stops too", async () => {
  assert.deepEqual(await run("audio-capture"), { starts: 1, errors: ["other"] });
});

test("silence keeps listening, but never more than 5 restarts in 10 s", async () => {
  const r = await run("no-speech");
  assert.equal(r.starts, 6);
  assert.deepEqual(r.errors, []);
});
