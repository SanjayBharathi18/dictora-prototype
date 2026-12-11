import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiErr } from "../../lib/api.ts";
import type { SttKind } from "../../../shared/schemas/sources.ts";
import { createLineQueue, isFatal, MAX_LINE_CHARS, micTrouble, type QueuedLine } from "./recorder.ts";

const tick = () => new Promise<void>((r) => setImmediate(r));
const line = (text: string, english: string | null = null): QueuedLine => ({ text, english });

/** A server that answers each batch when the test says so. */
function heldServer() {
  const calls: { seq: number; stt: SttKind; texts: string[] }[] = [];
  const answers: ((err?: unknown) => void)[] = [];
  const send = (seq: number, stt: SttKind, lines: QueuedLine[]) => {
    calls.push({ seq, stt, texts: lines.map((l) => l.text) });
    return new Promise<void>((resolve, reject) => answers.push((err) => (err ? reject(err) : resolve())));
  };
  const answer = async (err?: unknown) => {
    answers.shift()!(err);
    await tick();
  };
  return { calls, send, answer };
}

test("lines go out in numbered batches, one at a time, each batch heard one way", async () => {
  const server = heldServer();
  const q = createLineQueue({ send: server.send });
  q.push(line("one"), "browser");
  q.push(line("two"), "browser");
  q.push(line("three"), "browser");
  q.push(line("four"), "cloud");
  assert.deepEqual(server.calls, [{ seq: 1, stt: "browser", texts: ["one"] }], "one request in flight");
  assert.equal(q.state.pending, 4);
  await server.answer();
  await server.answer();
  q.push(line("five"), "cloud");
  await server.answer();
  await server.answer();
  await q.flush();
  assert.deepEqual(server.calls, [
    { seq: 1, stt: "browser", texts: ["one"] },
    { seq: 2, stt: "browser", texts: ["two", "three"] },
    { seq: 3, stt: "cloud", texts: ["four"] },
    { seq: 4, stt: "cloud", texts: ["five"] },
  ]);
  assert.deepEqual(q.state, { pending: 0, sent: 5, failing: false, closed: false });
});

test("a batch stays under its size and count limits", async () => {
  const sizes: number[] = [];
  const q = createLineQueue({
    send: async (_seq, _stt, lines) => void sizes.push(lines.length),
    maxBytes: 60,
    maxLines: 3,
  });
  // The first line goes alone (sent at once); the rest wait and are batched.
  for (const t of ["a", "bbbbbbbbbbbbbbb", "ccccccccccccccc", "ddddddddddddddd", "e", "f", "g", "h"])
    q.push(line(t), "typed");
  await q.flush();
  assert.equal(
    sizes.reduce((a, b) => a + b, 0),
    8,
  );
  assert.ok(Math.max(...sizes) <= 3);
  assert.ok(sizes.length >= 4, `batches: ${sizes.join(",")}`);
});

test("a lost batch is sent again with the same number; a fatal refusal closes the queue", async () => {
  const waits: number[] = [];
  const server = heldServer();
  const q = createLineQueue({ send: server.send, sleep: async (ms) => void waits.push(ms) });
  q.push(line("hello"), "cloud");
  await server.answer(new ApiErr(0, "offline", "Can't reach the server.", "", {}));
  assert.equal(q.state.failing, true);
  await server.answer(new ApiErr(503, "server_error", "Busy.", "", {}));
  await server.answer();
  await q.flush();
  assert.deepEqual(
    server.calls.map((c) => c.seq),
    [1, 1, 1],
    "the same batch, the same number",
  );
  assert.deepEqual(waits, [1000, 2000]);
  assert.equal(q.state.failing, false);

  q.push(line("after the end"), "cloud");
  const closed = new ApiErr(409, "recording_closed", "This recording has ended.", "", {});
  await server.answer(closed);
  await q.flush();
  assert.equal(q.state.closed, true);
  assert.equal(q.error, closed);
  q.push(line("ignored"), "cloud");
  assert.equal(server.calls.length, 4, "nothing more is sent");
});

test("a line is trimmed and cut to the server's limit; an English line equal to the words is dropped", async () => {
  const got: QueuedLine[] = [];
  const q = createLineQueue({ send: async (_s, _k, lines) => void got.push(...lines) });
  q.push(line("   "), "typed");
  q.push(line(" Take rest ", "Take rest"), "cloud");
  q.push(line("x".repeat(MAX_LINE_CHARS + 50), "  "), "browser");
  await q.flush();
  assert.deepEqual(got[0], { text: "Take rest", english: null });
  assert.equal(got[1]!.text.length, MAX_LINE_CHARS);
  assert.equal(got[1]!.english, null);
  assert.equal(got.length, 2);
});

test("what is retried and what is not; why the microphone did not start", () => {
  const err = (status: number) => new ApiErr(status, "x", "", "", {});
  assert.deepEqual(
    [400, 403, 404, 409, 413].map((s) => isFatal(err(s))),
    [true, true, true, true, true],
  );
  assert.deepEqual(
    [0, 408, 429, 500, 503].map((s) => isFatal(err(s))),
    [false, false, false, false, false],
  );
  assert.equal(isFatal(new Error("x")), false);
  assert.equal(micTrouble({ name: "NotAllowedError" }), "blocked");
  assert.equal(micTrouble("not-allowed"), "blocked");
  assert.equal(micTrouble({ name: "NotFoundError" }), "nomic");
  assert.equal(micTrouble({ name: "NotReadableError" }), "busy");
});
