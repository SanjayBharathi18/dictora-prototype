import { test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { serve } from "@hono/node-server";
import { loadConfig } from "./config.ts";
import type { Speech } from "./speech.ts";
import { setup } from "./test/kit.ts";

/*
 * The transcribe route refused some clips (no speech service, no consent, the rate limit) before it read
 * them. The reply then went out mid-upload, Node closed the socket, and the browser saw a network failure instead
 * of the error it acts on (consent_required opens the consent prompt). Over a real socket, as the browser sends.
 */
test("a refused clip still gets its JSON error over a real socket, never a closed connection", async () => {
  const { app } = setup(); // no keys: every clip is refused with 503 speech_unavailable
  let server: Server | undefined;
  const port = await new Promise<number>((resolve) => {
    // A plain HTTP/1.1 server here (serve() is typed for HTTP/2 too).
    server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, (info) =>
      resolve(info.port),
    ) as Server;
  });
  const clip = new Uint8Array(400_000); // about 12 s of 16 kHz WAV: more than the socket takes at once
  const got: string[] = [];
  try {
    for (let i = 0; i < 12; i++) {
      try {
        const res = await fetch(
          `http://127.0.0.1:${port}/api/speech/transcribe?mode=conversation&lang=ta-IN`,
          {
            method: "POST",
            headers: { "content-type": "audio/wav" },
            body: clip,
          },
        );
        got.push(`${res.status} ${((await res.json()) as { error: { code: string } }).error.code}`);
      } catch (err) {
        got.push(`network: ${(err as Error).message}`);
      }
    }
  } finally {
    server?.closeAllConnections();
    server?.close();
  }
  assert.deepEqual(got, Array(12).fill("503 speech_unavailable"));
});

test("the paid routes' limits can be set, default to room for a full venue, and say when to retry", async () => {
  const cfg = loadConfig({ DATA_DIR: ":memory:" } as NodeJS.ProcessEnv);
  assert.deepEqual([cfg.RATE_AI_PER_MIN, cfg.RATE_SPEECH_PER_MIN], [120, 600]);
  const speech: Speech = {
    transcribe: async () => ({ text: "BP 130/80", english: "BP 130/80", lang: "en-IN" }),
    translate: async (t) => t,
    speak: async () => [],
  };
  const { app } = setup({ env: { RATE_SPEECH_PER_MIN: "3" }, speech });
  const send = (mode: string) =>
    app.request(`/api/speech/transcribe?mode=${mode}&lang=en-IN`, {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body: new Uint8Array(4000),
    });
  assert.equal((await send("dictation")).status, 200); // 1 unit
  assert.equal((await send("conversation")).status, 200); // 2 units: 3 of 3
  const over = await send("dictation");
  assert.equal(over.status, 429);
  assert.equal(over.headers.get("retry-after"), "10");
  assert.equal(((await over.json()) as { error: { code: string } }).error.code, "rate_limited");
});
