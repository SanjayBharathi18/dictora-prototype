import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos } from "./db/repos.ts";
import { resetDemo, seedIfEmpty } from "./db/seed.ts";
import { seed as seedP2 } from "./db/seed-p2.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import type { Deps } from "./http.ts";
import type { LlmCall } from "./ai/llm.ts";
import type { Speech } from "./speech.ts";
import { createThread } from "./patient/thread.ts";
import { MEENAKSHI } from "../shared/demo/meenakshi.ts";

/** CH-12: talk to my prescription and the doctor inbox, through the API. */
function setup(opts: { env?: Record<string, string>; llm?: LlmCall | null; speech?: Speech | null } = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...opts.env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const deps: Deps = {
    cfg,
    db,
    repos,
    llm: opts.llm ?? null,
    speech: opts.speech ?? null,
    prompts: loadPrompts(),
  };
  const app = createApp(deps, { distDir: "__none__", ready: () => true });
  /** One browser: it keeps the cookies the server sets and sends them back, like a real one. */
  const browser = () => {
    const jar = new Map<string, string>();
    const call = async (method: string, path: string, body?: unknown) => {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await app.request(path, {
        method,
        headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      for (const line of res.headers.getSetCookie()) {
        const pair = line.split(";")[0]!;
        const name = pair.slice(0, pair.indexOf("="));
        const value = pair.slice(pair.indexOf("=") + 1);
        if (!value || /max-age=0/i.test(line)) jar.delete(name);
        else jar.set(name, value);
      }
      return { status: res.status, json: (await res.json()) as any };
    };
    return { call, jar };
  };
  return { cfg, db, repos, deps, browser };
}

type Setup = ReturnType<typeof setup>;
type Browser = ReturnType<Setup["browser"]>;

const count = (s: Setup, sql: string, ...args: unknown[]) =>
  (s.db.prepare(sql).get(...args) as { n: number }).n;

test("CH-12.T1 thread_message: the seed adds one labelled, sourced demo thread, and runs again without change", () => {
  const s = setup();
  const rows = createThread(s.db).list(MEENAKSHI.patientId);
  assert.deepEqual(
    rows.map((m) => [m.kind, m.lang, m.demo]),
    [
      ["question", "ta-IN", true],
      ["answer", "ta-IN", true],
    ],
  );
  const [q, a] = rows;
  assert.equal(q!.intent, "record");
  assert.equal(q!.by?.self, true, "she asked it herself");
  assert.equal(a!.parentId, q!.id);
  assert.equal(a!.mode, "rules");
  assert.match(a!.text, /^METFORMIN 500 — 1 மாத்திரை, காலை மற்றும் இரவு, சாப்பிட்ட பிறகு, 3 மாதங்கள்\.$/);
  assert.equal(a!.sources.length, 1, "C15: the answer names its source");
  const src = a!.sources[0]!;
  assert.equal(src.type, "record");
  if (src.type === "record") {
    assert.equal(src.sourceKey, "doctor_confirmed");
    assert.equal(src.doctor, s.cfg.DOCTOR_NAME);
    assert.equal(src.visitId, "v-meenakshi-3");
  }
  seedP2(s.db);
  seedP2(s.db);
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM thread_message"), 2);
});

test("CH-12.T1 a demo reset clears her thread with her (the key cascades) and seeds it again", () => {
  const s = setup();
  const thread = createThread(s.db);
  thread.add({ patientId: MEENAKSHI.patientId, kind: "feeling", lang: "ta-IN", text: "better" });
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM thread_message"), 3);
  resetDemo({ cfg: s.cfg, db: s.db, repos: s.repos });
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM thread_message"), 2);
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM thread_message WHERE demo = 0"), 0);
});
