import assert from "node:assert/strict";
import { loadConfig } from "../config.ts";
import { openDb, type Db } from "../db/connection.ts";
import { createRepos } from "../db/repos.ts";
import { seedIfEmpty } from "../db/seed.ts";
import { loadPrompts } from "../ai/prompts.ts";
import { createApp } from "../app.ts";
import type { Deps } from "../http.ts";
import type { LlmCall } from "../ai/llm.ts";
import type { Speech } from "../speech.ts";

/**
 * The server tests' kit: the app on a fresh in-memory database, seeded as demo mode seeds an empty one;
 * calls without cookies and browsers that keep them; sign-in; the log lines a call writes.
 */

type Options = {
  /** Host variables on top of DATA_DIR=:memory: and DEMO_MODE=on. */
  env?: Record<string, string>;
  llm?: LlmCall | null;
  speech?: Speech | null;
  /** Seed the demo data (the default), or start from the empty tables. */
  seed?: boolean;
};

/** A reply: its status, its JSON body (null when it is not JSON) and the response itself. */
type Reply = { status: number; json: any; res: Response };

export function setup(opts: Options = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...opts.env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  if (opts.seed !== false) seedIfEmpty({ cfg, db, repos });
  const deps: Deps = {
    cfg,
    db,
    repos,
    llm: opts.llm ?? null,
    speech: opts.speech ?? null,
    prompts: loadPrompts(),
  };
  const app = createApp(deps, { distDir: "__none__", ready: () => true });

  /** A body given as text is sent as it is; anything else as JSON. */
  const send = (method: string, path: string, body: unknown, headers: Record<string, string>) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });

  /** One request with no cookies. */
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    reply(await send(method, path, body, headers));

  /** One browser: it keeps the cookies the server sets and sends them back; `ip` is its address. */
  const browser = (ip?: string) => {
    const jar = new Map<string, string>();
    const raw = async (
      method: string,
      path: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ) => {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await send(method, path, body, {
        ...(ip ? { "x-forwarded-for": ip } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      });
      for (const line of res.headers.getSetCookie()) {
        const pair = line.split(";")[0]!;
        const name = pair.slice(0, pair.indexOf("="));
        const value = pair.slice(pair.indexOf("=") + 1);
        if (!value || /max-age=0/i.test(line)) jar.delete(name);
        else jar.set(name, value);
      }
      return res;
    };
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
      reply(await raw(method, path, body, headers));
    return { call, raw, jar };
  };

  return { cfg, db, repos, deps, app, call, browser };
}

export type Setup = ReturnType<typeof setup>;
export type Browser = ReturnType<Setup["browser"]>;

async function reply(res: Response): Promise<Reply> {
  const json = (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null;
  return { status: res.status, json, res };
}

/** Phone sign-in, as the app does it: ask for a code, then send the demo code back. Returns the verify reply. */
export async function signIn(b: Browser, phone: string): Promise<Reply> {
  const otp = await b.call("POST", "/api/auth/otp", { phone });
  assert.equal(otp.status, 200, JSON.stringify(otp.json));
  const v = await b.call("POST", "/api/auth/verify", { phone, code: otp.json.demoCode });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return v;
}

/** A new browser, signed in with `phone`. */
export async function signedIn(s: Setup, phone: string): Promise<Browser> {
  const b = s.browser();
  await signIn(b, phone);
  return b;
}

/** Demo doctor sign-in, as the doctor pages' list does it. */
export async function doctorSignIn(b: Browser, doctorId: string): Promise<Reply> {
  const r = await b.call("POST", "/api/auth/doctor", { doctorId });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r;
}

/** Runs `fn` with console output captured: its result, the lines written, and those lines as one text. */
export async function logged<T>(fn: () => Promise<T>): Promise<{ out: T; lines: string[]; text: string }> {
  const lines: string[] = [];
  const keep = { log: console.log, error: console.error };
  console.log = (...a: unknown[]) => void lines.push(a.join(" "));
  console.error = console.log;
  try {
    const out = await fn();
    return { out, lines, text: lines.join("\n") };
  } finally {
    Object.assign(console, keep);
  }
}

/** The `n` of a `SELECT COUNT(*) AS n …`. */
export function count(db: Db, sql: string, ...args: unknown[]): number {
  return (db.prepare(sql).get(...args) as { n: number }).n;
}
