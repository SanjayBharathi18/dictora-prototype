import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos } from "./db/repos.ts";
import { resetDemo, seedFeatures, seedIfEmpty } from "./db/seed.ts";
import { MEENAKSHI_ABHA_MASKED } from "./db/seed-p4sources.ts";
import { MEENAKSHI_VISITS } from "../shared/demo/meenakshi.ts";
import { shiftDate } from "../shared/record/sources.ts";
import { todayIst } from "./db/repos.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { bodyLimitFor } from "./hardening.ts";
import { LlmUnusable, type LlmCall } from "./ai/llm.ts";
import type { LlmExtract } from "../shared/schemas/sources.ts";
import { createItems, dataRootOf, resolveInside, sweepFiles } from "./record/items.ts";
import { MAX_TRANSCRIPT_CHARS, MAX_UPLOADS } from "./routes/p4-sources.ts";
import { createAccounts } from "./platform/accounts.ts";
import { createSessions } from "./auth/sessions.ts";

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
  return { cfg, db, repos, browser, root: dataRootOf(db) };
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

/** A fake LLM: answers from `replies` in turn (an Error is thrown), and records every call. */
function fakeLlm(...replies: (unknown | Error)[]) {
  const calls: Parameters<LlmCall>[0][] = [];
  const llm = (async (args: Parameters<LlmCall>[0]) => {
    calls.push(args);
    const next = replies.length > 1 ? replies.shift() : replies[0];
    if (next instanceof Error) throw next;
    return next;
  }) as LlmCall;
  return { llm, calls };
}

const RENAL: LlmExtract = {
  readable: true,
  docType: "lab_report",
  title: "Renal function test",
  date: "2026-11-30",
  facility: "Demo Lab",
  author: "Dr Demo Pathologist",
  lines: [
    {
      page: 1,
      kind: "lab_value",
      text: "Serum creatinine 0.9 mg/dL (0.6 - 1.1)",
      test: "Serum creatinine",
      value: "0.9",
      unit: "mg/dL",
      refRange: "0.6 - 1.1",
      flag: null,
      side: null,
      medicine: null,
      sourceText: null,
    },
    {
      page: 1,
      kind: "impression",
      text: "Renal function within normal limits",
      test: null,
      value: null,
      unit: null,
      refRange: null,
      flag: null,
      side: null,
      medicine: null,
      sourceText: null,
    },
  ],
};

test("CH-11 read with a key: the fake LLM's lines are stored live, conclusions first, label unchanged", async () => {
  const { llm, calls } = fakeLlm(RENAL);
  const s = setup({}, llm);
  const her = await signIn(s, MEENAKSHI_PHONE);
  const up = await upload(her);
  assert.equal(up.json.item.canRead, true, "a key: it can be read");
  assert.equal(up.json.item.extractMode, "none", "stored first, read next");
  const read = await her.call("POST", `/api/me/patients/${PID}/items/${up.json.item.id}/read?lang=en-IN`, {});
  assert.equal(read.status, 200, JSON.stringify(read.json));
  const item = read.json.item;
  assert.equal(read.json.reason, null);
  assert.equal(item.extractMode, "live");
  assert.equal(item.title, "Renal function test");
  assert.equal(item.date, "2026-11-30");
  assert.equal(item.facility, "Demo Lab");
  assert.equal(item.canRead, false, "read once");
  assert.deepEqual(
    item.lines.map((l: any) => [l.id, l.page, l.text]),
    [
      ["l1", 1, "Serum creatinine 0.9 mg/dL (0.6 - 1.1)"],
      ["l2", 1, "Renal function within normal limits"],
    ],
  );
  assert.equal(item.label.text, "Read by AI from your upload · not checked by a doctor");
  // The photo went to the model inline, with the read_upload budget.
  assert.equal(calls[0]!.label, "read_upload");
  assert.equal(calls[0]!.images![0]!.mime, "image/jpeg");
  assert.equal(calls[0]!.images![0]!.base64, JPEG.toString("base64"));
  // In the timeline: the conclusion leads the summary.
  const rec = await her.call("GET", `/api/me/patients/${PID}/record?lang=en-IN`);
  const entry = rec.json.entries.find((e: any) => e.id === item.id);
  assert.match(entry.summary, /^Renal function within normal limits\nSerum creatinine 0\.9/);
  const row = s.db
    .prepare("SELECT extract_mode, extract_json FROM record_item WHERE id = ?")
    .get(item.id) as any;
  assert.equal(row.extract_mode, "live");
  assert.equal(JSON.parse(row.extract_json).lines.length, 2);
  // Read once: a second read is refused.
  const again = await her.call("POST", `/api/me/patients/${PID}/items/${item.id}/read`, {});
  assert.equal(again.status, 409);
  assert.equal(again.json.error.code, "already_read");
});

test("CH-11 a failed read is stored as failed, says so, and can be tried again", async () => {
  const { llm } = fakeLlm(
    new LlmUnusable("no model answered: timeout"),
    { ...RENAL, readable: false },
    RENAL,
  );
  const s = setup({}, llm);
  const son = await signIn(s, KARTHIK_PHONE);
  const up = await upload(son, { docType: "prescription" });
  const url = `/api/me/patients/${PID}/items/${up.json.item.id}/read`;
  const first = await son.call("POST", url, {});
  assert.equal(first.status, 200);
  assert.equal(first.json.reason, "llm_failed");
  assert.equal(first.json.item.extractMode, "failed");
  assert.equal(first.json.item.title, "Prescription (photo) · reading failed");
  assert.equal(first.json.item.canRead, true, "she can try again");
  assert.deepEqual(first.json.item.lines, []);
  const second = await son.call("POST", url, {});
  assert.equal(second.json.reason, "nothing_read");
  assert.equal(second.json.item.extractMode, "failed");
  const third = await son.call("POST", url, {});
  assert.equal(third.json.item.extractMode, "live");
  assert.equal(third.json.item.title, "Renal function test");
  const audit = s.db
    .prepare("SELECT payload_json FROM audit_event WHERE type = 'record_read'")
    .all() as any[];
  assert.equal(audit.length, 3);
  assert.ok(
    audit.every((a) => !a.payload_json.includes("creatinine")),
    "no words in the audit",
  );
});

test("CH-11 zero keys: reading says it needs a key; LLM_MODE=rules with a key reads nothing either", async () => {
  const s = setup();
  const her = await signIn(s, MEENAKSHI_PHONE);
  const up = await upload(her);
  const read = await her.call("POST", `/api/me/patients/${PID}/items/${up.json.item.id}/read`, {});
  assert.equal(read.status, 503);
  assert.equal(read.json.error.code, "llm_unavailable");
  assert.equal(read.json.error.message, "Not read: AI reading needs a key.");
  const { llm, calls } = fakeLlm(RENAL);
  const rules = setup({ LLM_MODE: "rules" }, llm);
  const b = await signIn(rules, MEENAKSHI_PHONE);
  const up2 = await upload(b);
  assert.equal(up2.json.item.canRead, false);
  assert.equal(
    (await b.call("POST", `/api/me/patients/${PID}/items/${up2.json.item.id}/read`, {})).status,
    503,
  );
  assert.equal(calls.length, 0);
});

/** A new phone with a profile of its own, as she would register. Without demo mode (no OTP), signed in directly. */
async function newcomer(s: Setup, phone: string, name = "Lakshmi Devi") {
  if (!s.cfg.DEMO_MODE) {
    const p = s.repos.patients.create({
      name,
      ageYears: 58,
      sex: "F",
      phone,
      abhaNumber: null,
      preferredLanguage: "ta-IN",
      allergies: [],
      chronic: [],
    });
    const account = createAccounts(s.db).signIn(phone);
    const b = s.browser();
    b.jar.set("dx_pat", createSessions(s.db).start("patient", { accountId: account.id }));
    return { b, pid: p.id };
  }
  const b = await signIn(s, phone);
  const p = await b.call("POST", "/api/me/patients", {
    name,
    ageYears: 58,
    sex: "F",
    preferredLanguage: "ta-IN",
  });
  assert.equal(p.status, 201, JSON.stringify(p.json));
  return { b, pid: p.json.patientId as string };
}

test("CH-11 seed: Karthik sees her X-ray (demo) with its impression lines, the old prescription and ABHA records", async () => {
  const s = setup();
  const son = await signIn(s, KARTHIK_PHONE);
  const list = await son.call("GET", `/api/me/patients/${PID}/items?lang=en-IN`);
  assert.equal(list.status, 200);
  const byId = new Map(list.json.items.map((x: any) => [x.id, x]));
  const sep = MEENAKSHI_VISITS.find((v) => v.id === "v-meenakshi-2")!;
  const xray: any = byId.get("ri-m-xray");
  assert.equal(xray.title, "X-ray report, both knees");
  assert.equal(xray.date, shiftDate(shiftDate(todayIst(), -sep.daysAgo), 3), "just after the Sep visit");
  assert.equal(xray.demo, true);
  assert.equal(xray.extractMode, "demo");
  assert.equal(xray.kind, "upload");
  assert.equal(xray.label.key, "ai_read_upload");
  assert.equal(xray.facility, "Tulasi Imaging Centre");
  assert.equal(xray.file.mime, "image/svg+xml");
  assert.equal(xray.canRead, false);
  const one = await son.call("GET", `/api/me/patients/${PID}/items/ri-m-xray?lang=en-IN`);
  const right = one.json.lines.find((l: any) => l.kind === "impression" && l.side === "right");
  assert.equal(right.test, "X-ray knees");
  assert.match(
    right.text,
    /Severe tricompartmental osteoarthritis, right knee \(Kellgren-Lawrence grade IV\)/,
  );
  assert.match(one.json.text, /^Severe tricompartmental/, "the impression leads");
  const rx: any = byId.get("ri-m-old-rx");
  assert.match(rx.date, /^2025-/);
  const rxView = await son.call("GET", `/api/me/patients/${PID}/items/ri-m-old-rx`);
  const med = rxView.json.lines.find((l: any) => l.kind === "medicine");
  assert.deepEqual(
    [med.medicine.name, med.medicine.strength, med.medicine.frequency],
    ["Diclofenac", "50 mg", "BD"],
  );

  // ABHA (demo): her link and its two records, each labelled with its hospital and date.
  const abha = await son.call("GET", `/api/me/patients/${PID}/abha`);
  assert.deepEqual(
    { ...abha.json, linkedAt: null },
    { available: true, linked: true, abhaMasked: MEENAKSHI_ABHA_MASKED, linkedAt: null, demo: true },
  );
  const rec = await son.call("GET", `/api/me/patients/${PID}/record?lang=en-IN`);
  const labels = rec.json.entries.filter((e: any) => e.kind === "abha").map((e: any) => e.label.text);
  assert.deepEqual(labels, [
    "ABHA record (demo) · Sangam Clinical Laboratory, Chennai · 2 Jul 2024",
    "ABHA record (demo) · Thamarai Eye Hospital, Chennai · 15 Mar 2019",
  ]);
  const renal = rec.json.entries.find((e: any) => e.id === "abha-renal-p-meenakshi");
  assert.equal(renal.demo, true);
  assert.match(renal.summary, /Serum creatinine: 0\.9 mg\/dL/);
  const eye = await son.call("GET", `/api/me/patients/${PID}/items/abha-cataract-p-meenakshi`);
  assert.equal(eye.json.facility, "Thamarai Eye Hospital, Chennai");
  assert.ok(eye.json.lines.some((l: any) => l.kind === "procedure" && /Phacoemulsification/.test(l.text)));

  // The demo paper opens: fictional, text on paper, her name on it.
  const file = await son.raw("GET", xray.file.url);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "image/svg+xml");
  const svg = await file.text();
  assert.match(svg, /RADIOLOGY REPORT/);
  assert.match(svg, /DEMO · fictional/);
  assert.match(svg, /Patient: Meenakshi Sundaram, 72 F/);
  // A demo item is never "read" again.
  assert.equal((await son.call("POST", `/api/me/patients/${PID}/items/ri-m-xray/read`, {})).status, 409);
});

test("CH-11 seed: runs twice without change, writes the papers into DATA_DIR and survives a reset", () => {
  const dir = mkdtempSync(join(tmpdir(), "ch11-seed-"));
  try {
    const cfg = loadConfig({ DATA_DIR: dir, DEMO_MODE: "on" } as NodeJS.ProcessEnv);
    const db = openDb(dir);
    const repos = createRepos(db);
    seedIfEmpty({ cfg, db, repos });
    const count = () => (db.prepare("SELECT COUNT(*) AS n FROM record_item").get() as { n: number }).n;
    const n = count();
    assert.ok(n >= 4);
    seedFeatures(db);
    seedFeatures(db);
    assert.equal(count(), n, "a second run changes nothing");
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM abha_link").get() as { n: number }).n, 1);
    for (const id of ["ri-m-xray", "ri-m-old-rx", "abha-cataract-p-meenakshi", "abha-renal-p-meenakshi"]) {
      const file = join(dir, "uploads", `${id}.svg`);
      assert.ok(existsSync(file), id);
      assert.match(readFileSync(file, "utf8"), /Not a real report/);
    }
    // A reset takes her own uploads with her rows; the demo papers are written again.
    const orphan = join(dir, "uploads", "ri-0000.jpg");
    writeFileSync(orphan, JPEG);
    resetDemo({ cfg, db, repos });
    assert.equal(existsSync(orphan), false);
    assert.ok(existsSync(join(dir, "uploads", "ri-m-xray.svg")));
    assert.equal(count(), n);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CH-11 demo picker: adds a pre-read file once; demo mode only; only the picker's files", async () => {
  const s = setup();
  const { b, pid } = await newcomer(s, "9123400002");
  const add = await b.call("POST", `/api/me/patients/${pid}/demo-files?lang=en-IN`, {
    key: "old-prescription",
  });
  assert.equal(add.status, 201, JSON.stringify(add.json));
  const item = add.json.item;
  assert.equal(add.json.existing, false);
  assert.equal(item.demo, true);
  assert.equal(item.extractMode, "demo");
  assert.equal(item.kind, "upload");
  assert.equal(item.title, "Prescription, Sri Lakshmi Clinic");
  assert.ok(item.lines.some((l: any) => l.medicine?.name === "Diclofenac"));
  assert.equal(item.label.text, "Read by AI from your upload · not checked by a doctor");
  const svg = await (await b.raw("GET", item.file.url)).text();
  assert.match(svg, /Patient: Lakshmi Devi/);
  const again = await b.call("POST", `/api/me/patients/${pid}/demo-files`, { key: "old-prescription" });
  assert.equal(again.status, 200);
  assert.equal(again.json.existing, true);
  assert.equal(again.json.item.id, item.id);
  assert.equal(
    (await b.call("POST", `/api/me/patients/${pid}/demo-files`, { key: "cbc-report" })).status,
    201,
  );
  assert.equal(
    (await b.call("POST", `/api/me/patients/${pid}/demo-files`, { key: "xray-knees" })).status,
    400,
  );
  assert.equal((await b.call("POST", `/api/me/patients/${pid}/demo-files`, { key: "nope" })).status, 400);
  // Not hers: 403, as every route.
  assert.equal(
    (await b.call("POST", `/api/me/patients/${PID}/demo-files`, { key: "cbc-report" })).status,
    403,
  );
  // A demo file stays in her timeline, marked demo.
  const rec = await b.call("GET", `/api/me/patients/${pid}/record`);
  assert.ok(rec.json.entries.some((e: any) => e.id === item.id && e.demo));

  const off = setup({ DEMO_MODE: "off" });
  const { b: b2, pid: pid2 } = await newcomer(off, "9123400003");
  assert.equal(
    (await b2.call("POST", `/api/me/patients/${pid2}/demo-files`, { key: "cbc-report" })).status,
    404,
  );
});

test("CH-11 ABHA (demo): any 14 digits link once and import two labelled records; the number is never kept", async () => {
  const s = setup();
  const { b, pid } = await newcomer(s, "9123400004");
  const before = await b.call("GET", `/api/me/patients/${pid}/abha`);
  assert.deepEqual(before.json, {
    available: true,
    linked: false,
    abhaMasked: null,
    linkedAt: null,
    demo: true,
  });
  const bad = await b.call("POST", `/api/me/patients/${pid}/abha`, { abhaNumber: "1234" });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, "invalid_abha");
  assert.equal((await b.call("POST", `/api/me/patients/${pid}/abha`, {})).status, 400);
  const link = await b.call("POST", `/api/me/patients/${pid}/abha?lang=en-IN`, {
    abhaNumber: "91-7788-1234-5678",
  });
  assert.equal(link.status, 200, JSON.stringify(link.json));
  assert.equal(link.json.imported, 2);
  assert.equal(link.json.status.linked, true);
  assert.equal(link.json.status.abhaMasked, "xx-xxxx-xxxx-5678");
  assert.deepEqual(
    link.json.items.map((x: any) => [x.kind, x.demo, x.extractMode, x.label.text]),
    [
      ["abha", true, "demo", "ABHA record (demo) · Thamarai Eye Hospital, Chennai · 15 Mar 2019"],
      ["abha", true, "demo", "ABHA record (demo) · Sangam Clinical Laboratory, Chennai · 2 Jul 2024"],
    ],
  );
  // Idempotent: a second link imports nothing; a record she hid stays hidden.
  const eyeId = link.json.items[0].id;
  assert.equal(
    (await b.call("PATCH", `/api/me/patients/${pid}/items/${eyeId}`, { hidden: true })).status,
    200,
  );
  const twice = await b.call("POST", `/api/me/patients/${pid}/abha`, { abhaNumber: "91778812345678" });
  assert.equal(twice.json.imported, 0);
  assert.equal(twice.json.items.length, 2);
  assert.equal(twice.json.items[0].hidden, true);
  // Nowhere in the database is the number, and the patient row keeps none.
  const dump = JSON.stringify(
    ["abha_link", "audit_event", "record_item", "patient"].map((t) =>
      s.db.prepare(`SELECT * FROM ${t}`).all(),
    ),
  );
  assert.ok(!dump.includes("91778812345678") && !dump.includes("7788-1234"), "the number is not stored");
  assert.equal(
    (s.db.prepare("SELECT abha_number FROM patient WHERE id = ?").get(pid) as any).abha_number,
    null,
  );

  const off = setup({ DEMO_MODE: "off" });
  const { b: b2, pid: pid2 } = await newcomer(off, "9123400005");
  assert.equal((await b2.call("GET", `/api/me/patients/${pid2}/abha`)).json.available, false);
  const no = await b2.call("POST", `/api/me/patients/${pid2}/abha`, { abhaNumber: "91778812345678" });
  assert.equal(no.status, 503);
  assert.equal(no.json.error.code, "abha_unavailable");
});

const CONSENT = {
  doctorAgreed: true,
  given: true,
  method: "voice",
  transcript: "ஆமாம்",
  language: "ta-IN",
};

const startRecording = (b: Browser, over: Record<string, unknown> = {}, pid = PID) =>
  b.call("POST", `/api/me/patients/${pid}/recordings?lang=en-IN`, {
    consent: CONSENT,
    language: "ta-IN",
    stt: "browser",
    doctor: "Dr Rao",
    place: "Lakeside Clinic",
    ...over,
  });

const WORDS = [
  { text: "முழங்கால் வலி மூணு மாசமா இருக்கு", english: null },
  { text: "Take paracetamol 650 twice a day for five days" },
];

test("CH-11 her recording with zero keys: consent first, words in batches, kept as words only", async () => {
  const s = setup();
  const her = await signIn(s, MEENAKSHI_PHONE);
  // No doctor's yes, or no yes of hers: nothing opens.
  const noDoctor = await startRecording(her, { consent: { ...CONSENT, doctorAgreed: false } });
  assert.equal(noDoctor.status, 400);
  assert.equal(noDoctor.json.error.code, "consent_required");
  assert.equal((await startRecording(her, { consent: { ...CONSENT, given: false } })).status, 400);
  assert.equal((await startRecording(her, { consent: { ...CONSENT, method: "nod" } })).status, 400);

  const start = await startRecording(her);
  assert.equal(start.status, 201, JSON.stringify(start.json));
  const item = start.json.item;
  assert.equal(item.kind, "recording");
  assert.equal(item.title, "Visit recording · Dr Rao, Lakeside Clinic · in progress");
  assert.equal(item.recording.status, "recording");
  assert.equal(item.label.key, "patient_recording");
  assert.equal(item.author, null);
  assert.equal(item.file, null, "audio is never stored");
  // The consent is kept with the recording: how, in which language, and her words.
  const sess = s.db.prepare("SELECT * FROM recording_session WHERE item_id = ?").get(item.id) as any;
  assert.deepEqual(
    [sess.doctor_ok, sess.consent_method, sess.consent_transcript, sess.consent_language, sess.by_account],
    ["tap", "voice", "ஆமாம்", "ta-IN", "a-meenakshi"],
  );
  const audit = s.db
    .prepare("SELECT payload_json FROM audit_event WHERE type = 'recording_consent'")
    .get() as any;
  assert.deepEqual(JSON.parse(audit.payload_json), {
    patientId: PID,
    itemId: item.id,
    doctorAgreed: true,
    given: true,
    method: "voice",
    language: "ta-IN",
  });

  const lines = (seq: number, batch: unknown[], stt = "browser") =>
    her.call("POST", `/api/me/patients/${PID}/recordings/${item.id}/lines`, { seq, stt, lines: batch });
  const first = await lines(1, WORDS);
  assert.deepEqual(first.json, { ok: true, lineCount: 2, duplicate: false });
  assert.deepEqual(
    (await lines(1, WORDS)).json,
    { ok: true, lineCount: 2, duplicate: true },
    "sent twice, kept once",
  );
  const third = await lines(
    2,
    [{ text: "ரெண்டு வாரம் கழிச்சு வாங்க", english: "Come back after two weeks" }],
    "cloud",
  );
  assert.equal(third.json.lineCount, 3);
  assert.equal((await lines(3, [])).status, 400);
  assert.equal((await lines(4, [{ text: "   " }])).status, 400);

  const open = await her.call("GET", `/api/me/patients/${PID}/items/${item.id}`);
  assert.deepEqual(open.json.transcript, [
    { text: "முழங்கால் வலி மூணு மாசமா இருக்கு", english: null },
    { text: "Take paracetamol 650 twice a day for five days", english: null },
    { text: "ரெண்டு வாரம் கழிச்சு வாங்க", english: "Come back after two weeks" },
  ]);
  assert.deepEqual(open.json.recording.stt, ["browser", "cloud"]);
  assert.equal(open.json.canRead, false, "open: nothing to summarise yet");
  assert.equal(
    (await her.call("POST", `/api/me/patients/${PID}/items/${item.id}/read`, {})).json.error.code,
    "not_readable",
  );

  const fin = await her.call("POST", `/api/me/patients/${PID}/recordings/${item.id}/finish?lang=en-IN`, {
    durationSec: 95,
  });
  assert.equal(fin.status, 200, JSON.stringify(fin.json));
  assert.equal(fin.json.discarded, false);
  assert.equal(fin.json.item.extractMode, "none");
  assert.equal(fin.json.item.title, "Visit recording · Dr Rao, Lakeside Clinic · not summarised");
  assert.equal(fin.json.item.recording.status, "done");
  assert.equal(fin.json.item.recording.durationSec, 95);
  assert.equal(fin.json.item.recording.lineCount, 3);
  assert.deepEqual(fin.json.item.lines, []);
  assert.equal(fin.json.item.canRead, false);
  // Done: no more words; finishing again changes nothing.
  assert.equal((await lines(5, WORDS)).json.error.code, "recording_closed");
  const again = await her.call("POST", `/api/me/patients/${PID}/recordings/${item.id}/finish`, {
    durationSec: 1,
  });
  assert.equal(again.json.item.recording.durationSec, 95);

  // In her timeline and her son's, labelled as her words (no AI summary with zero keys); hiding stays hers.
  const son = await signIn(s, KARTHIK_PHONE);
  const rec = await son.call("GET", `/api/me/patients/${PID}/record?lang=en-IN`);
  const entry = rec.json.entries.find((e: any) => e.id === item.id);
  assert.equal(entry.label.text, "Words from your recording · not checked by a doctor");
  assert.match(entry.summary, /^முழங்கால் வலி/);
  assert.equal(entry.date, todayIst());
  const row = s.db
    .prepare("SELECT text, source, extract_mode FROM record_item WHERE id = ?")
    .get(item.id) as any;
  assert.equal(row.source, "patient_recording");
  assert.match(row.text, /\[English: Come back after two weeks\]$/);
  assert.equal(
    (await son.call("PATCH", `/api/me/patients/${PID}/items/${item.id}`, { hidden: true })).status,
    403,
  );
  // Not hers: 403.
  const stranger = await signIn(s, "9123400006");
  assert.equal(
    (await stranger.call("POST", `/api/me/patients/${PID}/recordings/${item.id}/lines`, {})).status,
    403,
  );
});

test("CH-11 an empty recording is not kept; one left open ends when the next starts; a cap on words", async () => {
  const s = setup();
  const son = await signIn(s, KARTHIK_PHONE);
  const empty = await startRecording(son, { doctor: null, place: null, stt: "typed" });
  assert.equal(empty.json.item.title, "Visit recording · in progress");
  const gone = await son.call("POST", `/api/me/patients/${PID}/recordings/${empty.json.item.id}/finish`, {
    durationSec: 4,
  });
  assert.deepEqual(gone.json, { item: null, discarded: true, reason: null });
  assert.equal((await son.call("GET", `/api/me/patients/${PID}/items/${empty.json.item.id}`)).status, 404);

  const a = await startRecording(son);
  await son.call("POST", `/api/me/patients/${PID}/recordings/${a.json.item.id}/lines`, {
    seq: 1,
    stt: "browser",
    lines: WORDS,
  });
  const next = await startRecording(son);
  assert.equal(next.status, 201);
  const left = await son.call("GET", `/api/me/patients/${PID}/items/${a.json.item.id}`);
  assert.equal(left.json.recording.status, "done");
  assert.equal(left.json.title, "Visit recording · Dr Rao, Lakeside Clinic · not summarised");
  assert.equal(left.json.transcript.length, 2, "her words are kept");

  // One left open (a closed tab) is stopped later from its page: its length is not known.
  const c = await startRecording(son);
  await son.call("POST", `/api/me/patients/${PID}/recordings/${c.json.item.id}/lines`, {
    seq: 1,
    stt: "browser",
    lines: WORDS,
  });
  const later = await son.call("POST", `/api/me/patients/${PID}/recordings/${c.json.item.id}/finish`, {
    durationSec: null,
  });
  assert.equal(later.status, 200);
  assert.equal(later.json.item.recording.status, "done");
  assert.equal(later.json.item.recording.durationSec, null);
  const b = await startRecording(son);

  // A recording keeps at most MAX_TRANSCRIPT_CHARS of words.
  s.db
    .prepare("UPDATE record_item SET text = ? WHERE id = ?")
    .run("x".repeat(MAX_TRANSCRIPT_CHARS - 10), b.json.item.id);
  const long = await son.call("POST", `/api/me/patients/${PID}/recordings/${b.json.item.id}/lines`, {
    seq: 1,
    stt: "browser",
    lines: [{ text: "one more sentence than fits" }],
  });
  assert.equal(long.status, 413);
  assert.equal(long.json.error.code, "recording_too_long");
  assert.equal(
    (await son.call("POST", `/api/me/patients/${PID}/recordings/nope/finish`, { durationSec: 1 })).status,
    404,
  );
  assert.equal(
    (
      await son.call("POST", `/api/me/patients/${PID}/recordings/ri-m-xray/lines`, {
        seq: 1,
        stt: "browser",
        lines: WORDS,
      })
    ).status,
    404,
    "not a recording",
  );
});

const SUMMARY = {
  readable: true,
  docType: "visit_recording",
  title: "Visit recording",
  date: null,
  facility: null,
  author: null,
  lines: [
    {
      page: 1,
      kind: "medicine",
      text: "Paracetamol 650 twice a day for 5 days",
      test: null,
      value: null,
      unit: null,
      refRange: null,
      flag: null,
      side: null,
      medicine: {
        name: "Paracetamol",
        strength: "650",
        dose: null,
        frequency: "twice a day",
        duration: "5 days",
      },
      sourceText: "Take paracetamol 650 twice a day for five days",
    },
    {
      page: 1,
      kind: "diagnosis",
      text: "Gout",
      test: null,
      value: null,
      unit: null,
      refRange: null,
      flag: null,
      side: null,
      medicine: null,
      sourceText: "the doctor said it is gout",
    },
  ],
};

test("CH-11 her recording with a key: a grounded summary, labelled as hers and unchecked", async () => {
  const { llm, calls } = fakeLlm(new LlmUnusable("no model answered: timeout"), SUMMARY);
  const s = setup({}, llm);
  const her = await signIn(s, MEENAKSHI_PHONE);
  const start = await startRecording(her, { stt: "cloud" });
  const id = start.json.item.id;
  await her.call("POST", `/api/me/patients/${PID}/recordings/${id}/lines`, {
    seq: 1,
    stt: "cloud",
    lines: WORDS,
  });
  // The first summary fails: kept as words, "summary failed", and she can try again.
  const fin = await her.call("POST", `/api/me/patients/${PID}/recordings/${id}/finish?lang=en-IN`, {
    durationSec: 30,
  });
  assert.equal(fin.json.item.extractMode, "failed");
  assert.equal(fin.json.reason, "llm_failed");
  assert.equal(fin.json.item.title, "Visit recording · Dr Rao, Lakeside Clinic · summary failed");
  assert.equal(fin.json.item.canRead, true);
  assert.equal(fin.json.item.transcript.length, 2);
  const read = await her.call("POST", `/api/me/patients/${PID}/items/${id}/read?lang=en-IN`, {});
  assert.equal(read.status, 200, JSON.stringify(read.json));
  const item = read.json.item;
  assert.equal(item.extractMode, "live");
  assert.equal(item.title, "Visit recording · Dr Rao, Lakeside Clinic");
  assert.equal(item.docType, "visit_recording");
  assert.deepEqual(
    item.lines.map((l: any) => [l.text, l.sourceText]),
    [["Paracetamol 650 twice a day for 5 days", "Take paracetamol 650 twice a day for five days"]],
    "'Gout' was never said: dropped",
  );
  assert.equal(item.label.text, "AI summary of your recording · not checked by a doctor");
  assert.equal(calls.at(-1)!.label, "summarise_recording");
  assert.match(calls.at(-1)!.user, /Take paracetamol 650 twice a day for five days/);
  const audit = s.db
    .prepare("SELECT payload_json FROM audit_event WHERE type = 'recording_summary'")
    .all() as any[];
  assert.deepEqual(
    audit.map((a) => JSON.parse(a.payload_json).mode),
    ["failed", "live"],
  );
  assert.equal(JSON.parse(audit[1].payload_json).dropped, 1);
  // The transcript stays the item's text.
  const row = s.db.prepare("SELECT text, extract_json FROM record_item WHERE id = ?").get(id) as any;
  assert.match(row.text, /^முழங்கால் வலி/);
  assert.equal(JSON.parse(row.extract_json).lines.length, 1);
});
