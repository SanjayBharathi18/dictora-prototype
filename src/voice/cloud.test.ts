import { test } from "node:test";
import assert from "node:assert/strict";
import { createChunkRecorder } from "./cloud.ts";

type FakeTrack = { stopped: boolean; stop(): void };

/** A microphone whose permission prompt stays open until `allow()` is called. */
function fakeMic() {
  const track: FakeTrack = {
    stopped: false,
    stop() {
      this.stopped = true;
    },
  };
  const stream = { getTracks: () => [track] };
  let allow = () => {};
  const pending = new Promise<typeof stream>((resolve) => (allow = () => resolve(stream)));
  let contexts = 0;
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    value: { getUserMedia: () => pending },
    configurable: true,
  });
  Object.defineProperty(globalThis, "AudioContext", {
    value: class {
      sampleRate = 48_000;
      destination = {};
      constructor() {
        contexts++;
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
      createScriptProcessor() {
        return { onaudioprocess: null, connect() {}, disconnect() {} };
      }
      async close() {}
    },
    configurable: true,
  });
  return { track, allow, contexts: () => contexts };
}

test("BUG-016: stop() during the permission prompt closes the mic as soon as it opens", async () => {
  const mic = fakeMic();
  const rec = createChunkRecorder({ onChunk: () => assert.fail("no audio may be captured after stop") });
  const starting = rec.start();
  await rec.stop();
  mic.allow();
  await starting;
  assert.equal(mic.track.stopped, true, "the mic track is stopped");
  assert.equal(mic.contexts(), 0, "no audio graph is built");
  assert.equal(rec.active, false);
});

test("start then stop records and releases the mic", async () => {
  const mic = fakeMic();
  const rec = createChunkRecorder({ onChunk: () => undefined });
  const starting = rec.start();
  mic.allow();
  await starting;
  assert.equal(rec.active, true);
  assert.equal(mic.contexts(), 1);
  await rec.stop();
  assert.equal(rec.active, false);
  assert.equal(mic.track.stopped, true);
});

test("a stopped recorder cannot be started again", async () => {
  const mic = fakeMic();
  const rec = createChunkRecorder({ onChunk: () => undefined });
  await rec.stop();
  mic.allow();
  await rec.start();
  assert.equal(rec.active, false);
  assert.equal(mic.contexts(), 0);
});

test("BUG-062: a chunk the speech service doesn't answer in time is skipped with a timeout error", async () => {
  const { transcribe, CHUNK_TIMEOUT_MS } = await import("./cloud.ts");
  const { ApiErr } = await import("../lib/api.ts");
  assert.deepEqual(CHUNK_TIMEOUT_MS, { dictation: 10_000, conversation: 15_000 });
  const real = globalThis.fetch;
  let aborted = false;
  // A request that hangs until its signal ends it, like a stuck upstream call.
  globalThis.fetch = ((_url: string, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        aborted = true;
        reject(init.signal!.reason);
      });
    })) as typeof fetch;
  // AbortSignal.timeout() doesn't keep Node running; this timer does, until the test ends.
  const keepAlive = setTimeout(() => {}, 5000);
  try {
    const started = Date.now();
    await assert.rejects(transcribe(new Blob([]), "en-IN", "dictation", undefined, 30), (err: unknown) => {
      assert.ok(err instanceof ApiErr);
      assert.equal(err.code, "timeout");
      assert.equal(err.status, 0); // counts toward the switch to the browser mic (stt-fallback.ts)
      return true;
    });
    assert.ok(aborted, "the request was cancelled");
    assert.ok(Date.now() - started < 1000);
  } finally {
    clearTimeout(keepAlive);
    globalThis.fetch = real;
  }
});

test("BUG-062: a refused connection is still 'offline', not a timeout", async () => {
  const { transcribe } = await import("./cloud.ts");
  const { ApiErr } = await import("../lib/api.ts");
  const real = globalThis.fetch;
  globalThis.fetch = (() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch;
  try {
    await assert.rejects(transcribe(new Blob([]), "hi-IN", "conversation"), (err: unknown) => {
      assert.ok(err instanceof ApiErr);
      assert.equal(err.code, "offline");
      return true;
    });
  } finally {
    globalThis.fetch = real;
  }
});
