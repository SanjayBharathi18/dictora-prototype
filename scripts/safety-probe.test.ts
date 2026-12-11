import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../server/config.ts";
import { openDb } from "../server/db/connection.ts";
import { createRepos } from "../server/db/repos.ts";
import { seedIfEmpty } from "../server/db/seed.ts";
import { loadPrompts } from "../server/ai/prompts.ts";
import { createApp } from "../server/app.ts";
import { leakedIds, runProbe } from "./safety-probe.ts";

/* CH-04.T14: the safety probe passes against the app with zero keys (rules mode). */

test("the safety probe passes locally with zero keys", async () => {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on" } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const app = createApp(
    { cfg, db, repos, llm: null, speech: null, prompts: loadPrompts() },
    { distDir: "__none__", ready: () => true },
  );
  const viaApp = ((url: string | URL | Request, init?: RequestInit) =>
    app.request(new URL(String(url)).pathname + new URL(String(url)).search, init)) as typeof fetch;
  const checks = await runProbe("http://probe.test", viaApp);
  const failed = checks.filter((c) => !c.ok);
  assert.deepEqual(failed, [], JSON.stringify(checks, null, 1));
  assert.equal(checks.filter((c) => !c.name.startsWith("(")).length, 5);
});

test("leakedIds finds ID keys and UUID values at any depth", () => {
  assert.deepEqual(leakedIds({ firstName: "Ramesh", rx: [{ name: "PARACETAMOL" }] }), []);
  assert.deepEqual(leakedIds({ rx: [{ id: "x" }] }), ["$.rx[0].id"]);
  assert.deepEqual(leakedIds({ note: "see 0f8fad5b-d9cb-469f-a165-70867728950e" }), ["$.note"]);
});
