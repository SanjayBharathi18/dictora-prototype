import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { bodyLimitFor } from "./hardening.ts";
import type { LlmCall } from "./ai/llm.ts";
import { createItems, dataRoot, resolveInside, sweepFiles } from "./record/items.ts";
import { MAX_UPLOADS } from "./routes/p4-sources.ts";

/** CH-11: uploads, demo files, ABHA (demo) and her recordings, through the API. */
function setup(env: Record<string, string> = {}, llm: LlmCall | null = null) {
  const cfg = loadConfig({
    DATA_DIR: ":memory:",
    DEMO_MODE: "on",
    ...(llm ? { LLM_MODE: "live" } : {}),
    ...env,
  } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const app = createApp(
    { cfg, db, repos, llm, speech: null, prompts: loadPrompts() },
    { distDir: "__none__", ready: () => true },
  );
  /** One browser: it keeps the cookies the server sets and sends them back, like a real one. */
  const browser = () => {
    const jar = new Map<string, string>();
    const raw = async (
      method: string,
      path: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ) => {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await app.request(path, {
        method,
        headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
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
    const call = async (
      method: string,
      path: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ) => {
      const res = await raw(method, path, body, headers);
      return { status: res.status, json: (await res.json()) as any };
    };
    return { call, raw, jar };
  };
  return { cfg, db, repos, browser, root: dataRoot(cfg.DATA_DIR) };
}

type Setup = ReturnType<typeof setup>;
type Browser = ReturnType<Setup["browser"]>;

const MEENAKSHI_PHONE = "9000000021";
const KARTHIK_PHONE = "9000000022";
const PID = "p-meenakshi";

async function signIn(s: Setup, phone: string): Promise<Browser> {
  const b = s.browser();
  const otp = await b.call("POST", "/api/auth/otp", { phone });
  assert.equal(otp.status, 200, JSON.stringify(otp.json));
  const v = await b.call("POST", "/api/auth/verify", { phone, code: otp.json.demoCode });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return b;
}

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
/** A tiny JPEG as far as the server can tell: its magic bytes and some padding. */
const JPEG = Buffer.from([
  0xff,
  0xd8,
  0xff,
  0xe0,
  0,
  16,
  ...ascii("JFIF"),
  0,
  ...Array(64).fill(7),
  0xff,
  0xd9,
]);
const GIF = Buffer.from([...ascii("GIF89a"), ...Array(32).fill(1)]);
const pdfOf = (pages: number) =>
  Buffer.from(
    `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count ${pages} /Kids [] >> endobj\n` +
      Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj << /Type /Page /Parent 2 0 R >> endobj`).join(
        "\n",
      ) +
      "\n%%EOF",
    "latin1",
  );

const upload = (b: Browser, over: Record<string, unknown> = {}, pid = PID) =>
  b.call("POST", `/api/me/patients/${pid}/uploads`, {
    docType: "lab_report",
    mime: "image/jpeg",
    data: JPEG.toString("base64"),
    ...over,
  });

test("CH-11 upload with zero keys: stored, 'not read', in her timeline, its file served only with access", async () => {
  const s = setup();
  const her = await signIn(s, MEENAKSHI_PHONE);
  const up = await upload(her, { date: "2026-11-02" });
  assert.equal(up.status, 201, JSON.stringify(up.json));
  const item = up.json.item;
  assert.equal(item.kind, "upload");
  assert.equal(item.extractMode, "none");
  assert.equal(item.title, "Lab report (photo) · not read");
  assert.equal(item.date, "2026-11-02");
  assert.equal(item.docType, "lab_report");
  assert.deepEqual(item.lines, []);
  assert.equal(item.canRead, false, "no key: nothing can read it");
  assert.equal(item.demo, false);
  // In her language (Tamil, her account's), from CH-09's label words.
  assert.deepEqual(item.label, {
    key: "ai_read_upload",
    text: "நீங்கள் பதிவேற்றியதிலிருந்து AI படித்தது · மருத்துவர் சரிபார்க்கவில்லை",
  });
  assert.equal(item.file.mime, "image/jpeg");
  assert.equal(item.file.pages, 1);
  assert.equal(item.file.url, `/api/me/patients/${PID}/items/${item.id}/file`);

  // On disk under DATA_DIR/uploads/<itemId>.jpg, as record_item.file_path says.
  const row = s.db.prepare("SELECT * FROM record_item WHERE id = ?").get(item.id) as any;
  assert.equal(row.file_path, `uploads/${item.id}.jpg`);
  assert.equal(row.source, "ai_read_upload");
  assert.equal(row.extract_mode, "none");
  assert.equal(row.created_by, "a-meenakshi");
  assert.deepEqual(readFileSync(join(s.root, row.file_path)), JPEG);

  // In her timeline, with its one label (CH-09 builds it from the kind).
  const rec = await her.call("GET", `/api/me/patients/${PID}/record`);
  const entry = rec.json.entries.find((e: any) => e.id === item.id);
  assert.equal(entry.title, "Lab report (photo) · not read");
  assert.equal(entry.label.key, "ai_read_upload");

  // The list and the item view.
  const list = await her.call("GET", `/api/me/patients/${PID}/items`);
  assert.equal(list.status, 200);
  assert.equal(list.json.canRead, false);
  assert.ok(list.json.items.some((x: any) => x.id === item.id && x.lineCount === 0));
  const one = await her.call("GET", `/api/me/patients/${PID}/items/${item.id}?lang=en-IN`);
  assert.equal(one.json.title, item.title);
  assert.equal(one.json.label.text, "Read by AI from your upload · not checked by a doctor");

  // The file: hers and her son's to open; nobody else's.
  const file = await her.raw("GET", item.file.url);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "image/jpeg");
  assert.equal(file.headers.get("cache-control"), "private, no-store");
  assert.equal(file.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), JPEG);
  const son = await signIn(s, KARTHIK_PHONE);
  assert.equal((await son.raw("GET", item.file.url)).status, 200);
  assert.equal((await s.browser().call("GET", item.file.url)).status, 401);
  const stranger = await signIn(s, "9123400001");
  assert.equal((await stranger.call("GET", item.file.url)).status, 403);
  assert.equal((await stranger.call("GET", `/api/me/patients/${PID}/items`)).status, 403);
  assert.equal((await stranger.call("POST", `/api/me/patients/${PID}/uploads`, {})).status, 403);

  // Hiding is hers alone (CH-09's PATCH, C18); a hidden item stays in her view, marked.
  assert.equal(
    (await son.call("PATCH", `/api/me/patients/${PID}/items/${item.id}`, { hidden: true })).status,
    403,
  );
  assert.equal(
    (await her.call("PATCH", `/api/me/patients/${PID}/items/${item.id}`, { hidden: true })).status,
    200,
  );
  assert.equal((await her.call("GET", `/api/me/patients/${PID}/items/${item.id}`)).json.hidden, true);
  assert.equal((await son.call("GET", `/api/me/patients/${PID}/items/${item.id}`)).json.hidden, true);
  assert.equal(
    (await her.call("PATCH", `/api/me/patients/${PID}/items/${item.id}`, { hidden: false })).status,
    200,
  );

  // Her son can add a paper too; it is marked as his.
  const his = await upload(son, {
    docType: "prescription",
    mime: "application/pdf",
    data: pdfOf(2).toString("base64"),
  });
  assert.equal(his.status, 201);
  assert.equal(his.json.item.title, "Prescription (PDF) · not read");
  assert.equal(his.json.item.file.pages, 2);
  assert.equal(
    (s.db.prepare("SELECT created_by FROM record_item WHERE id = ?").get(his.json.item.id) as any).created_by,
    "a-karthik",
  );
  // English for him, by his account's language; Tamil on request.
  assert.equal(
    (await son.call("GET", `/api/me/patients/${PID}/items/${item.id}?lang=ta-IN`)).json.label.key,
    "ai_read_upload",
  );
  assert.equal((await son.call("GET", `/api/me/patients/${PID}/items/${item.id}?lang=xx`)).status, 400);
  assert.equal((await son.call("GET", `/api/me/patients/${PID}/items/nope`)).status, 404);
  assert.equal((await son.call("GET", `/api/me/patients/${PID}/items/nope/file`)).status, 404);
});

test("CH-11 uploads are judged by their bytes: type, size, pages and how many", async () => {
  const s = setup();
  const her = await signIn(s, MEENAKSHI_PHONE);
  const gif = await upload(her, { mime: "image/png", data: GIF.toString("base64") });
  assert.equal(gif.status, 415);
  assert.equal(gif.json.error.code, "unsupported_file");
  // The phone said PNG; the bytes say JPEG: the bytes win.
  const said = await upload(her, { mime: "image/png" });
  assert.equal(said.status, 201);
  assert.equal(said.json.item.file.mime, "image/jpeg");
  const six = await upload(her, { mime: "application/pdf", data: pdfOf(6).toString("base64") });
  assert.equal(six.status, 422);
  assert.equal(six.json.error.code, "too_many_pages");
  assert.equal(six.json.error.pages, 6);
  const five = await upload(her, { mime: "application/pdf", data: pdfOf(5).toString("base64") });
  assert.equal(five.status, 201);
  assert.equal(five.json.item.file.pages, 5);
  assert.equal((await upload(her, { data: "not base64!!" })).status, 400);
  assert.equal((await upload(her, { docType: "selfie" })).status, 400);
  assert.equal((await upload(her, { date: "yesterday" })).status, 400);
  // A future date is not trusted.
  assert.equal((await upload(her, { date: "2999-01-01" })).json.item.date, null);
  // Too large: said by the request's length before the body is read.
  const big = await her.call("POST", `/api/me/patients/${PID}/uploads`, "{}", {
    "content-length": String(8_100_000),
  });
  assert.equal(big.status, 413);
  assert.equal(big.json.error.code, "file_too_large");
  // Uploads must be JSON, like every write (hardening.ts).
  assert.equal(
    (await her.call("POST", `/api/me/patients/${PID}/uploads`, "x", { "content-type": "image/jpeg" })).status,
    415,
  );
  // A cap per profile; demo files don't count.
  const items = createItems(s.db);
  const have = items.uploadCount(PID);
  for (let i = have; i < MAX_UPLOADS; i++)
    items.insert({
      patientId: PID,
      kind: "upload",
      title: "x",
      date: null,
      source: "ai_read_upload",
      author: null,
      filePath: null,
      mime: null,
      pages: null,
      text: null,
      extract: null,
      extractMode: "none",
      demo: false,
      createdBy: null,
    });
  const full = await upload(her);
  assert.equal(full.status, 409);
  assert.equal(full.json.error.code, "too_many_uploads");
});

test("CH-11 files: only inside DATA_DIR; the upload route alone takes 8 MB; orphans are swept", async () => {
  assert.equal(resolveInside("/data", "uploads/a.jpg"), "/data/uploads/a.jpg");
  assert.equal(resolveInside("/data", "../etc/passwd"), null);
  assert.equal(resolveInside("/data", "uploads/../../etc/passwd"), null);
  assert.equal(resolveInside("/data", "/etc/passwd"), null);
  assert.equal(resolveInside("/data", "uploads/a\0.jpg"), null);
  assert.equal(resolveInside("/data", ""), null);

  assert.equal(bodyLimitFor("POST", "/api/me/patients/p-1/uploads"), 8 * 1024 * 1024);
  assert.equal(bodyLimitFor("POST", "/api/me/patients/p-1/uploads/x"), 64 * 1024);
  assert.equal(bodyLimitFor("POST", "/api/me/patients/p-1/recordings"), 64 * 1024);
  assert.equal(bodyLimitFor("PATCH", "/api/me/patients/p-1/items/x"), 64 * 1024);

  // A row whose path leaves DATA_DIR is never read.
  const s = setup();
  const her = await signIn(s, MEENAKSHI_PHONE);
  const up = await upload(her);
  s.db.prepare("UPDATE record_item SET file_path = '../../etc/passwd' WHERE id = ?").run(up.json.item.id);
  const evil = await her.call("GET", `/api/me/patients/${PID}/items/${up.json.item.id}/file`);
  assert.equal(evil.status, 404);
  assert.equal(evil.json.error.code, "file_missing");

  // Sweep: a file no item points to goes; the others stay.
  const keep = await upload(her);
  mkdirSync(join(s.root, "uploads"), { recursive: true });
  const orphan = join(s.root, "uploads", "ri-orphan.jpg");
  writeFileSync(orphan, JPEG);
  writeFileSync(join(s.root, "uploads", "notes.txt"), "not ours");
  assert.ok(sweepFiles(s.db, s.root) >= 1);
  assert.equal(existsSync(orphan), false);
  assert.equal(existsSync(join(s.root, "uploads", "notes.txt")), true, "only our own names");
  assert.equal(existsSync(join(s.root, `uploads/${keep.json.item.id}.jpg`)), true);
});
