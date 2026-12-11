import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { createTries, normalizeCode } from "./record/share.ts";
import { LlmUnusable } from "./ai/llm.ts";
import { addDoneVisit, daysAgo } from "./db/seed-helpers.ts";
import { emptyNote } from "../shared/schemas/note.ts";
import { askRecord, RULES_LEAD_IN } from "./record/ask.ts";
import { labelDate } from "../shared/record/provenance.ts";
import { panelInput, procedureOf } from "./record/panels.ts";
import { demoRecord } from "../shared/record/demo-record.ts";
import { istDay } from "../shared/time/days.ts";

/** CH-10: sharing her record, the doctor's side and the brief, through the API. */

type FakeLlm = Parameters<typeof createApp>[0]["llm"];

const MEENAKSHI = { phone: "9000000021", pid: "p-meenakshi" };
const KARTHIK = "9000000022";

function setup(env: Record<string, string> = {}, llm: FakeLlm = null) {
  const cfg = loadConfig({
    DATA_DIR: ":memory:",
    DEMO_MODE: "on",
    TRUST_PROXY: "on",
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
  const browser = (ip = "203.0.113.7") => {
    const jar = new Map<string, string>();
    const call = async (method: string, path: string, body?: unknown) => {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await app.request(path, {
        method,
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": ip,
          ...(cookie ? { cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      for (const line of res.headers.getSetCookie()) {
        const pair = line.split(";")[0]!;
        const name = pair.slice(0, pair.indexOf("="));
        const value = pair.slice(pair.indexOf("=") + 1);
        if (!value || /max-age=0/i.test(line)) jar.delete(name);
        else jar.set(name, value);
      }
      const type = res.headers.get("content-type") ?? "";
      const json = type.includes("json") ? ((await res.json()) as any) : null;
      return { status: res.status, json, res };
    };
    return { call, jar };
  };
  return { cfg, db, repos, app, browser };
}

type Setup = ReturnType<typeof setup>;
type Browser = ReturnType<Setup["browser"]>;

async function signIn(b: Browser, phone: string) {
  const otp = await b.call("POST", "/api/auth/otp", { phone });
  assert.equal(otp.status, 200, JSON.stringify(otp.json));
  const v = await b.call("POST", "/api/auth/verify", { phone, code: otp.json.demoCode });
  assert.equal(v.status, 200, JSON.stringify(v.json));
}

async function doctorSignIn(b: Browser, doctorId: string) {
  const r = await b.call("POST", "/api/auth/doctor", { doctorId });
  assert.equal(r.status, 200, JSON.stringify(r.json));
}

const shares = (pid = MEENAKSHI.pid) => `/api/me/patients/${pid}/shares`;

type ItemPart = {
  id: string;
  kind?: string;
  title?: string;
  date?: string | null;
  source?: string;
  author?: string | null;
  filePath?: string | null;
  mime?: string | null;
  text?: string | null;
  extract?: unknown;
  hidden?: boolean;
};

/** A record item, as CH-11 would store it. */
function addItem(s: Setup, p: ItemPart, pid = MEENAKSHI.pid) {
  s.db
    .prepare(
      `INSERT INTO record_item (id, patient_id, kind, title, item_date, source, author, file_path, mime, pages, text,
         extract_json, extract_mode, hidden, demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 1, ?)`,
    )
    .run(
      p.id,
      pid,
      p.kind ?? "upload",
      p.title ?? "Report",
      p.date === undefined ? "2026-12-01" : p.date,
      p.source ?? "Jayanagar Diagnostics",
      p.author ?? null,
      p.filePath ?? null,
      p.mime ?? null,
      p.text ?? null,
      p.extract === undefined ? null : JSON.stringify(p.extract),
      p.extract === undefined ? "none" : "demo",
      p.hidden ? 1 : 0,
      new Date().toISOString(),
    );
}

/** She shows a code; Dr Vikram (signed in) types it. */
async function claimed(s: Setup) {
  const her = s.browser("198.51.100.21");
  await signIn(her, MEENAKSHI.phone);
  const made = await her.call("POST", shares(), {});
  assert.equal(made.status, 201, JSON.stringify(made.json));
  const doc = s.browser("203.0.113.40");
  await doctorSignIn(doc, "d-vikram");
  const claim = await doc.call("POST", "/api/record-access/claim", { code: made.json.code });
  assert.equal(claim.status, 200, JSON.stringify(claim.json));
  const access = `/api/record-access/${claim.json.accessId}`;
  return { her, doc, made, claim, access, sid: made.json.share.id as string };
}

/** …and she says yes, by voice, in Tamil. */
async function approved(s: Setup) {
  const c = await claimed(s);
  const yes = await c.her.call("POST", `${shares()}/${c.sid}/decide`, {
    allow: true,
    method: "voice",
    transcript: "ஆமா",
    language: "ta-IN",
  });
  assert.equal(yes.status, 200, JSON.stringify(yes.json));
  return c;
}

test("CH-10 share lifecycle: code → claim → pending → her yes → record → revoke → 403", async () => {
  const s = setup();
  const { her, doc, made, claim, access, sid } = await claimed(s);
  assert.match(made.json.token, /^[A-Za-z0-9_-]{22}$/);
  assert.match(made.json.code, /^\d{6}$/);
  assert.equal(made.json.share.status, "open");
  const until = Date.parse(made.json.share.claimUntil) - Date.parse(made.json.share.createdAt);
  assert.equal(until, 15 * 60_000, "claimable for 15 minutes");
  assert.match(claim.json.accessId, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(claim.json.status, "claimed");

  // Only hashes are stored: never the token, the code or the access id.
  const row = JSON.stringify(s.db.prepare("SELECT * FROM share WHERE id = ?").get(sid));
  for (const secret of [made.json.token, made.json.code, claim.json.accessId])
    assert.ok(!row.includes(secret), "a secret is stored in the clear");

  // Waiting: the status says who claimed it, but nothing of hers; the record is 403 share_pending.
  const st = await doc.call("GET", `${access}/status`);
  assert.equal(st.status, 200);
  assert.equal(st.json.status, "claimed");
  assert.equal(st.json.patient, null);
  assert.deepEqual(st.json.claimer, {
    kind: "doctor",
    name: "Dr Vikram Shetty",
    hospital: "Banyan Tree Orthopaedic Hospital",
    specialty: "Orthopaedics",
    signedIn: true,
  });
  assert.equal(st.json.canConsult, false);
  const early = await doc.call("GET", `${access}/timeline`);
  assert.equal(early.status, 403);
  assert.equal(early.json.error.code, "share_pending");

  // Her app sees the claim and who made it.
  const list = await her.call("GET", shares());
  assert.equal(list.json.shares[0].status, "claimed");
  assert.equal(list.json.shares[0].claimer.name, "Dr Vikram Shetty");
  assert.ok(list.json.shares[0].answerBy);

  // Her yes, by voice in Tamil: stored with method, transcript, language and who held the phone (C4).
  const yes = await her.call("POST", `${shares()}/${sid}/decide`, {
    allow: true,
    method: "voice",
    transcript: "ஆமா",
    language: "ta-IN",
  });
  assert.equal(yes.status, 200);
  assert.equal(yes.json.share.status, "approved");
  assert.equal(
    Date.parse(yes.json.share.expiresAt) - Date.parse(yes.json.share.decidedAt),
    24 * 3600_000,
    "24 hours",
  );
  assert.deepEqual(
    { ...yes.json.share.consent, at: "" },
    {
      given: true,
      method: "voice",
      transcript: "ஆமா",
      language: "ta-IN",
      by: "a-meenakshi",
      role: "self",
      at: "",
    },
  );
  const again = await her.call("POST", `${shares()}/${sid}/decide`, {
    allow: false,
    method: "tap",
    transcript: null,
    language: "ta-IN",
  });
  assert.equal(again.status, 409);
  assert.equal(again.json.error.code, "share_not_pending");

  // Approved: her basics and the record.
  const ok = await doc.call("GET", `${access}/status`);
  assert.equal(ok.json.status, "approved");
  assert.equal(ok.json.patient.name, "Meenakshi Sundaram");
  assert.equal(ok.json.canConsult, true);
  assert.equal(ok.json.canNote, false);
  const tl = await doc.call("GET", `${access}/timeline`);
  assert.equal(tl.status, 200);
  assert.ok(tl.json.entries.length >= 3);

  // She sees what he opened; status checks before her yes are not reads.
  const views = await her.call("GET", `${shares()}/${sid}/views`);
  assert.deepEqual(
    views.json.views.map((v: any) => v.what),
    ["timeline", "status"],
  );
  assert.equal((await her.call("GET", shares())).json.shares[0].views, 2);

  // She stops sharing: his next call is 403; stopping twice is a conflict.
  const stop = await her.call("POST", `${shares()}/${sid}/revoke`, {});
  assert.equal(stop.status, 200);
  assert.equal(stop.json.share.status, "revoked");
  const after = await doc.call("GET", `${access}/timeline`);
  assert.equal(after.status, 403);
  assert.equal(after.json.error.code, "share_revoked");
  assert.equal((await doc.call("GET", `${access}/status`)).json.status, "revoked");
  const twice = await her.call("POST", `${shares()}/${sid}/revoke`, {});
  assert.equal(twice.status, 409);
  assert.equal(twice.json.error.code, "share_closed");
});

test("CH-10 a guest claims with a name and hospital; she says no", async () => {
  const s = setup();
  const her = s.browser("198.51.100.21");
  await signIn(her, MEENAKSHI.phone);
  const made = await her.call("POST", shares(), {});
  const guest = s.browser("203.0.113.50");
  const anonymous = await guest.call("POST", "/api/record-access/claim", { code: made.json.code });
  assert.equal(anonymous.status, 400);
  assert.equal(anonymous.json.error.code, "guest_required");
  const bad = await guest.call("POST", "/api/record-access/claim", {
    token: made.json.token,
    guest: { name: "D", hospital: "City Clinic" },
  });
  assert.equal(bad.status, 400, "a one-letter name is not a name");
  const claim = await guest.call("POST", "/api/record-access/claim", {
    token: made.json.token,
    guest: { name: "Dr Anitha Rao", hospital: "City Clinic, Jayanagar" },
  });
  assert.equal(claim.status, 200);
  const access = `/api/record-access/${claim.json.accessId}`;
  const st = await guest.call("GET", `${access}/status`);
  assert.deepEqual(st.json.claimer, {
    kind: "guest",
    name: "Dr Anitha Rao",
    hospital: "City Clinic, Jayanagar",
    specialty: null,
    signedIn: false,
  });
  const sid = made.json.share.id;
  const no = await her.call("POST", `${shares()}/${sid}/decide`, {
    allow: false,
    method: "tap",
    transcript: null,
    language: "ta-IN",
  });
  assert.equal(no.json.share.status, "declined");
  assert.equal(no.json.share.expiresAt, null);
  const tl = await guest.call("GET", `${access}/timeline`);
  assert.equal(tl.status, 403);
  assert.equal(tl.json.error.code, "share_declined");
  assert.equal((await guest.call("GET", `${access}/status`)).json.status, "declined");
  // A used token or code can't be claimed again.
  const reuse = await s.browser("203.0.113.51").call("POST", "/api/record-access/claim", {
    token: made.json.token,
    guest: { name: "Someone Else", hospital: "Elsewhere" },
  });
  assert.equal(reuse.status, 409);
  assert.equal(reuse.json.error.code, "share_used");
});

test("CH-10 wrong codes: 5 tries per client, then even the right code is refused", async () => {
  const s = setup();
  const her = s.browser("198.51.100.21");
  await signIn(her, MEENAKSHI.phone);
  const made = await her.call("POST", shares(), {});
  const code: string = made.json.code;
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
  const doc = s.browser("203.0.113.60");
  await doctorSignIn(doc, "d-vikram");
  for (let left = 4; left >= 0; left--) {
    const r = await doc.call("POST", "/api/record-access/claim", { code: left === 2 ? "12" : wrong });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, "code_invalid");
    assert.equal(r.json.error.triesLeft, left);
  }
  const right = await doc.call("POST", "/api/record-access/claim", { code });
  assert.equal(right.status, 429);
  assert.ok(right.res.headers.get("retry-after"));
  // Another client still can; spaces in the code are fine.
  const other = s.browser("203.0.113.61");
  await doctorSignIn(other, "d-vikram");
  const ok = await other.call("POST", "/api/record-access/claim", {
    code: `${code.slice(0, 3)} ${code.slice(3)}`,
  });
  assert.equal(ok.status, 200);
  // An unknown QR token is a 404, not a wrong code.
  const unknown = await other.call("POST", "/api/record-access/claim", { token: "A".repeat(22) });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.json.error.code, "share_not_found");
});

test("CH-10 time-outs: an old code, an unanswered claim and a 24-hour access all expire", async () => {
  const s = setup();
  const her = s.browser("198.51.100.21");
  await signIn(her, MEENAKSHI.phone);
  const past = new Date(Date.now() - 60_000).toISOString();

  // A code past its 15 minutes.
  const a = await her.call("POST", shares(), {});
  s.db.prepare("UPDATE share SET claim_until = ? WHERE id = ?").run(past, a.json.share.id);
  const doc = s.browser("203.0.113.70");
  await doctorSignIn(doc, "d-vikram");
  const late = await doc.call("POST", "/api/record-access/claim", { code: a.json.code });
  assert.equal(late.status, 409);
  assert.equal(late.json.error.code, "code_expired");
  assert.equal((await her.call("GET", shares())).json.shares[0].status, "expired");

  // A new code ends her earlier unclaimed one.
  const b = await her.call("POST", shares(), {});
  const c = await her.call("POST", shares(), {});
  const old = await doc.call("POST", "/api/record-access/claim", { token: b.json.token });
  assert.equal(old.status, 409);
  assert.equal(old.json.error.code, "code_expired");

  // A claim she never answers expires after 30 minutes.
  const claim = await doc.call("POST", "/api/record-access/claim", { code: c.json.code });
  assert.equal(claim.status, 200);
  s.db
    .prepare("UPDATE share SET claimed_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 31 * 60_000).toISOString(), c.json.share.id);
  const access = `/api/record-access/${claim.json.accessId}`;
  assert.equal((await doc.call("GET", `${access}/status`)).json.status, "expired");
  const tl = await doc.call("GET", `${access}/timeline`);
  assert.equal(tl.json.error.code, "share_expired");
  const yes = await her.call("POST", `${shares()}/${c.json.share.id}/decide`, {
    allow: true,
    method: "tap",
    transcript: null,
    language: "ta-IN",
  });
  assert.equal(yes.status, 409, "too late to answer");

  // An approved share ends after its 24 hours.
  const t = setup();
  const x = await approved(t);
  t.db.prepare("UPDATE share SET expires_at = ? WHERE id = ?").run(past, x.sid);
  const gone = await x.doc.call("GET", `${x.access}/timeline`);
  assert.equal(gone.status, 403);
  assert.equal(gone.json.error.code, "share_expired");
});

test("CH-10 a doctor's claim opens only in that doctor's sign-in (R1.8)", async () => {
  const s = setup();
  const { doc, access, made } = await approved(s);
  const other = s.browser("203.0.113.80");
  await doctorSignIn(other, "d-default");
  const otherCall = await other.call("GET", `${access}/timeline`);
  assert.equal(otherCall.status, 403);
  assert.equal(otherCall.json.error.code, "share_other_doctor");
  const nobody = await s.browser("203.0.113.81").call("GET", `${access}/status`);
  assert.equal(nobody.status, 403);
  assert.equal(nobody.json.error.code, "share_other_doctor");
  // The same doctor in a new tab types the code again: a fresh access id; the old one stops working.
  const again = await doc.call("POST", "/api/record-access/claim", { code: made.json.code });
  assert.equal(again.status, 200);
  assert.equal(again.json.status, "approved");
  assert.notEqual(`/api/record-access/${again.json.accessId}`, access);
  assert.equal((await doc.call("GET", `/api/record-access/${again.json.accessId}/timeline`)).status, 200);
  assert.equal((await doc.call("GET", `${access}/timeline`)).status, 404);
  // Another doctor can't take it over with the same code.
  const taken = await other.call("POST", "/api/record-access/claim", { code: made.json.code });
  assert.equal(taken.json.error.code, "share_used");
  // A malformed access id is a 404.
  assert.equal((await doc.call("GET", "/api/record-access/short/status")).status, 404);
});

test("CH-10 family shares for her; strangers can't; new codes are rate-limited", async () => {
  const s = setup();
  const son = s.browser("198.51.100.22");
  await signIn(son, KARTHIK);
  const made = await son.call("POST", shares(), {});
  assert.equal(made.status, 201);
  const doc = s.browser("203.0.113.90");
  await doctorSignIn(doc, "d-vikram");
  const claim = await doc.call("POST", "/api/record-access/claim", { code: made.json.code });
  const yes = await son.call("POST", `${shares()}/${made.json.share.id}/decide`, {
    allow: true,
    method: "voice",
    transcript: "சரி",
    language: "ta-IN",
  });
  assert.equal(yes.status, 200);
  assert.equal(yes.json.share.consent.by, "a-karthik");
  assert.equal(yes.json.share.consent.role, "family");
  assert.equal(
    (await doc.call("GET", `/api/record-access/${claim.json.accessId}/status`)).json.status,
    "approved",
  );

  const stranger = s.browser("198.51.100.99");
  await signIn(stranger, "9876500001");
  const r = await stranger.call("GET", shares());
  assert.equal(r.status, 403);
  assert.equal((await stranger.call("GET", `${shares()}/${made.json.share.id}/views`)).status, 403);
  assert.equal((await s.browser().call("POST", shares(), {})).status, 401);

  let last = 0;
  for (let i = 0; i < 10; i++) last = (await son.call("POST", shares(), {})).status;
  assert.equal(last, 429, "10 new codes per account in 10 minutes (one was made above)");
});

test("CH-10 the visible record: hidden visits and items never reach the doctor", async () => {
  const s = setup();
  addItem(s, { id: "item-xray", title: "X-ray report, both knees", text: "Severe OA right knee." });
  addItem(s, {
    id: "item-private",
    title: "Private note",
    text: "Something she keeps to herself.",
    hidden: true,
  });
  const { her, doc, access, sid } = await approved(s);
  const hide = await her.call("PATCH", "/api/me/patients/p-meenakshi/visits/v-meenakshi-1", { hidden: true });
  assert.equal(hide.status, 200);

  const tl = await doc.call("GET", `${access}/timeline`);
  assert.equal(tl.status, 200);
  assert.equal(tl.json.hiddenCount, 2);
  const ids = tl.json.entries.map((e: any) => e.id);
  // Her visible papers seeded by CH-11 (X-ray report, old prescription, two ABHA records) come too.
  assert.deepEqual(ids.sort(), [
    "abha-cataract-p-meenakshi",
    "abha-renal-p-meenakshi",
    "item-xray",
    "ri-m-old-rx",
    "ri-m-xray",
    "v-meenakshi-2",
    "v-meenakshi-3",
  ]);
  assert.ok(tl.json.entries.every((e: any) => e.hidden === false && e.label.text));
  assert.ok(!JSON.stringify(tl.json).includes("Something she keeps"));

  // A hidden visit or item can't be opened by id either.
  assert.equal((await doc.call("GET", `${access}/visits/v-meenakshi-1`)).status, 404);
  assert.equal((await doc.call("GET", `${access}/items/item-private`)).status, 404);
  assert.equal((await doc.call("GET", `${access}/visits/v-unknown`)).status, 404);

  // A visible visit: the note as confirmed, and the transcript in English with the words as said.
  const v = await doc.call("GET", `${access}/visits/v-meenakshi-3`);
  assert.equal(v.status, 200);
  assert.equal(v.json.label.key, "doctor_confirmed");
  assert.equal(v.json.transcriptLabel.key, "transcript");
  assert.equal(
    v.json.findings.notes,
    "X-ray of both knees, standing: severe osteoarthritis of the right knee.",
  );
  assert.equal(v.json.plan.referral.to, "Orthopaedics");
  const patientLine = v.json.transcript.find((l: any) => l.speaker === "patient");
  assert.equal(patientLine.lang, "ta-IN");
  assert.ok(patientLine.english);
  const item = await doc.call("GET", `${access}/items/item-xray`);
  assert.equal(item.status, 200);
  assert.equal(item.json.label.key, "ai_read_upload");
  assert.equal(item.json.file, null);

  // Her log names what was opened, with the visit's date.
  const views = (await her.call("GET", `${shares()}/${sid}/views`)).json.views;
  assert.deepEqual(
    views.slice(0, 3).map((x: any) => x.what),
    ["item", "visit", "timeline"],
  );
  assert.equal(views[1].date, s.repos.visits.get("v-meenakshi-3")!.visitDate);

  // Showing it again brings it back.
  await her.call("PATCH", "/api/me/patients/p-meenakshi/visits/v-meenakshi-1", { hidden: false });
  assert.equal((await doc.call("GET", `${access}/timeline`)).json.hiddenCount, 1);
  assert.equal((await doc.call("GET", `${access}/visits/v-meenakshi-1`)).status, 200);
});

test("CH-10 an item's file is read under DATA_DIR only", async () => {
  const root = mkdtempSync(join(tmpdir(), "ch10-files-"));
  try {
    const dataDir = join(root, "data");
    mkdirSync(join(dataDir, "uploads"), { recursive: true });
    writeFileSync(join(dataDir, "uploads", "scan.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    writeFileSync(join(dataDir, "uploads", "notes.html"), "<script>alert(1)</script>");
    writeFileSync(join(root, "secret.txt"), "outside");
    symlinkSync(join(root, "secret.txt"), join(dataDir, "uploads", "link.png"));
    const s = setup({ DATA_DIR: dataDir });
    addItem(s, { id: "item-scan", filePath: "uploads/scan.png", mime: "image/png" });
    addItem(s, { id: "item-html", filePath: "uploads/notes.html", mime: "text/html" });
    addItem(s, { id: "item-up", filePath: "../secret.txt", mime: "text/plain" });
    addItem(s, { id: "item-abs", filePath: join(root, "secret.txt"), mime: "text/plain" });
    addItem(s, { id: "item-link", filePath: "uploads/link.png", mime: "image/png" });
    addItem(s, { id: "item-gone", filePath: "uploads/missing.png", mime: "image/png" });
    const { doc, access } = await approved(s);

    const ok = await doc.call("GET", `${access}/items/item-scan/file`);
    assert.equal(ok.status, 200);
    assert.equal(ok.res.headers.get("content-type"), "image/png");
    assert.match(ok.res.headers.get("content-disposition")!, /^inline; filename="item-scan\.png"$/);
    assert.equal(ok.res.headers.get("cache-control"), "no-store");
    assert.deepEqual([...new Uint8Array(await ok.res.arrayBuffer())], [0x89, 0x50, 0x4e, 0x47]);
    assert.equal((await doc.call("GET", `${access}/items/item-scan`)).json.file.inline, true);

    const html = await doc.call("GET", `${access}/items/item-html/file`);
    assert.equal(html.status, 200);
    assert.equal(html.res.headers.get("content-type"), "application/octet-stream");
    assert.match(html.res.headers.get("content-disposition")!, /^attachment;/);

    for (const id of ["item-up", "item-abs", "item-link", "item-gone"]) {
      const r = await doc.call("GET", `${access}/items/${id}/file`);
      assert.equal(r.status, 404, id);
    }
    // Without the share, nothing.
    const stranger = s.browser("203.0.113.99");
    assert.equal((await stranger.call("GET", `${access}/items/item-scan/file`)).status, 403);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("CH-10 the brief: Meenakshi's case on one screen, every line with its source (zero keys)", async () => {
  const s = setup();
  const { her, doc, access, sid } = await approved(s);
  const v3 = s.repos.visits.get("v-meenakshi-3")!;
  // Two check-ins since her last visit, one with how she felt.
  const due = new Date(Date.parse(v3.confirmedAt!) + 86_400_000).toISOString();
  s.db
    .prepare(
      "INSERT INTO checkin (id, patient_id, due_at, answer, method, feeling_json, created_at) VALUES (?, 'p-meenakshi', ?, ?, 'voice', ?, ?)",
    )
    .run("c1", due, "taken", JSON.stringify({ text: "Knee pain is less today" }), due);
  s.db
    .prepare(
      "INSERT INTO checkin (id, patient_id, due_at, answer, method, created_at) VALUES ('c2', 'p-meenakshi', ?, 'not_taken', 'tap', ?)",
    )
    .run(due, due);
  // …and her daily feeling in the thread today (CH-12).
  const felt = await her.call("POST", "/api/me/patients/p-meenakshi/feelings", {
    feeling: "better",
    method: "voice",
  });
  assert.equal(felt.status, 200, JSON.stringify(felt.json));

  const r = await doc.call("GET", `${access}/brief`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const b = r.json;
  assert.equal(b.extraction, "rules");
  assert.equal(b.patient.name, "Meenakshi Sundaram");
  const problems = b.problems.map((p: any) => p.text);
  assert.ok(problems.includes("Type 2 diabetes mellitus"));
  assert.ok(problems.includes("Hypertension"));
  assert.ok(problems.includes("Primary osteoarthritis of the right knee, severe"));
  const meds = b.medicines.map((m: any) => m.text.split(" ")[0]);
  assert.deepEqual(meds.sort(), ["Amlodipine", "Metformin"]);
  assert.equal(b.allergies[0].text, "Sulfa drugs (rash)");
  assert.deepEqual(
    b.loops.map((l: any) => [l.kind, l.mode]),
    [
      ["test", "note"],
      ["referral", "note"],
      ["follow_up", "note"],
      ["stopped", "rules"],
      ["watch", "rules"],
    ],
  );
  assert.match(b.loops[0].text, /^HbA1c/);
  assert.match(b.loops[3].text, /^Diclofenac stopped/);
  assert.match(b.loops[4].text, /ankles swell/);
  for (const line of [...b.problems, ...b.medicines, ...b.allergies, ...b.results, ...b.loops]) {
    assert.ok(line.sourceKey && line.label && line.quote, line.id);
    assert.ok(line.visitId || line.itemId, line.id);
  }
  assert.equal(b.procedure.id, "tkr");
  // Since her last visit (none at Banyan Tree: her latest anywhere).
  assert.equal(b.since.atViewerHospital, false);
  assert.equal(b.since.from.visitId, "v-meenakshi-3");
  assert.deepEqual(b.since.doses, { taken: 1, notTaken: 1, unsure: 0 });
  assert.deepEqual(
    b.since.feelings.map((f: any) => f.text),
    ["Felt better", "Knee pain is less today"],
    "newest first: today's feeling from the thread, then the check-in's",
  );
  assert.equal((await her.call("GET", `${shares()}/${sid}/views`)).json.views[0].what, "brief");

  // An upload with a matching test name closes the HbA1c loop (R4.3).
  addItem(s, {
    id: "item-hba1c",
    title: "Lab report",
    date: new Date().toISOString().slice(0, 10),
    extract: {
      docType: "lab_report",
      title: "HbA1c report",
      date: null,
      facility: "Jayanagar Diagnostics",
      author: null,
      lines: [
        {
          id: "l1",
          page: 1,
          kind: "lab_value",
          text: "HbA1c 7.9 %",
          test: "HbA1c",
          value: "7.9",
          unit: "%",
          refRange: "4.0-5.6",
          flag: "high",
          side: null,
          medicine: null,
          sourceText: null,
        },
      ],
    },
  });
  const after = (await doc.call("GET", `${access}/brief`)).json;
  assert.ok(!after.loops.some((l: any) => l.kind === "test"));
  assert.equal(after.results[0].itemId, "item-hba1c");
  assert.equal(after.results[0].sourceKey, "ai_read_upload");
});

test("CH-10 since last visit counts from her last visit at the viewer's hospital (R7.2)", async () => {
  const s = setup();
  // She was at Banyan Tree 100 days ago, before the GP's October visit.
  const note = emptyNote();
  note.chiefComplaint = "Knee pain, first orthopaedic visit";
  addDoneVisit(s.repos, MEENAKSHI.pid, daysAgo(100), 777, 300, note, {
    id: "v-banyan-old",
    hospitalId: "h-banyan",
    doctorId: "d-vikram",
  });
  const old = s.repos.visits.get("v-banyan-old")!;
  const at = (days: number) => new Date(Date.parse(old.confirmedAt!) + days * 86_400_000).toISOString();
  const add = s.db.prepare(
    "INSERT INTO checkin (id, patient_id, due_at, answer, method, created_at) VALUES (?, 'p-meenakshi', ?, ?, 'tap', ?)",
  );
  add.run("b1", at(-1), "taken", at(-1)); // before it: not counted
  add.run("b2", at(2), "taken", at(2));
  add.run("b3", at(3), "unsure", at(3));
  const { doc, access } = await approved(s);
  const b = (await doc.call("GET", `${access}/brief`)).json;
  assert.equal(b.since.atViewerHospital, true);
  assert.equal(b.since.from.visitId, "v-banyan-old");
  assert.deepEqual(b.since.doses, { taken: 1, notTaken: 0, unsure: 1 });
  assert.deepEqual(b.since.questions, [], "she asked nothing since");

  // A guest has no hospital: from her latest visit anywhere.
  const t = setup();
  const her = t.browser("198.51.100.21");
  await signIn(her, MEENAKSHI.phone);
  const made = await her.call("POST", shares(), {});
  const guest = t.browser("203.0.113.55");
  const claim = await guest.call("POST", "/api/record-access/claim", {
    code: made.json.code,
    guest: { name: "Dr Guest", hospital: "Guest Clinic" },
  });
  await her.call("POST", `${shares()}/${made.json.share.id}/decide`, {
    allow: true,
    method: "tap",
    transcript: null,
    language: "ta-IN",
  });
  const g = (await guest.call("GET", `/api/record-access/${claim.json.accessId}/brief`)).json;
  assert.equal(g.since.atViewerHospital, false);
  assert.equal(g.since.from.visitId, "v-meenakshi-3");
});

test("CH-10 the brief with an LLM: grounded finds kept and cached, invented ones dropped", async () => {
  let calls = 0;
  const llm = (async (args: { label: string; user: string; signal?: AbortSignal }) => {
    assert.equal(args.label, "extract_loops");
    assert.ok(args.signal, "every call has a signal");
    calls++;
    const input = JSON.parse(args.user) as { doctorSaid: string[] };
    const items = [];
    if (input.doctorSaid.some((l) => l.includes("stop the diclofenac")))
      items.push(
        {
          kind: "stopped",
          drug: "Diclofenac",
          reason: "it is causing the stomach burning",
          sourceText: "Please stop the diclofenac; it is causing the stomach burning.",
        },
        // Invented: never said.
        {
          kind: "stopped",
          drug: "Aspirin",
          reason: "bleeding risk",
          sourceText: "Stop the aspirin, it can cause bleeding.",
        },
        // A real line, but the drug isn't in it.
        {
          kind: "stopped",
          drug: "Metformin",
          reason: null,
          sourceText: "Do quadriceps exercises twice a day",
        },
      );
    if (input.doctorSaid.some((l) => l.includes("orthopaedic opinion")))
      items.push({
        kind: "watch",
        drug: null,
        reason: null,
        sourceText: "See me again after the orthopaedic opinion.",
      });
    return { items };
  }) as unknown as FakeLlm;
  const s = setup({ LLM_MODE: "live" }, llm);
  const { doc, access } = await approved(s);
  const b = (await doc.call("GET", `${access}/brief`)).json;
  assert.equal(b.extraction, "live");
  assert.equal(calls, 3, "one call per visit");
  const stops = b.loops.filter((l: any) => l.kind === "stopped");
  assert.deepEqual(
    stops.map((l: any) => [l.drug, l.mode]),
    [["Diclofenac", "live"]],
  );
  const watch = b.loops.filter((l: any) => l.kind === "watch").map((l: any) => [l.text, l.mode]);
  assert.deepEqual(watch, [
    ["See me again after the orthopaedic opinion.", "live"],
    ["If your ankles swell, tell the doctor.", "rules"],
  ]);
  const cached = s.db
    .prepare("SELECT visit_id, note_version, mode FROM visit_extract ORDER BY visit_id")
    .all();
  assert.deepEqual(
    cached.map((x: any) => [x.visit_id, x.note_version, x.mode]),
    ["v-meenakshi-1", "v-meenakshi-2", "v-meenakshi-3"].map((id) => [
      id,
      s.repos.notes.get(id)!.version,
      "live",
    ]),
    "one row per visit and note version",
  );
  await doc.call("GET", `${access}/brief`);
  assert.equal(calls, 3, "cached per visit and note version");

  // A model that can't answer: rules only, the failure cached.
  const t = setup({ LLM_MODE: "live" }, (async () => {
    throw new LlmUnusable("no model");
  }) as unknown as FakeLlm);
  const x = await approved(t);
  const rules = (await x.doc.call("GET", `${x.access}/brief`)).json;
  assert.equal(rules.extraction, "rules");
  assert.ok(rules.loops.some((l: any) => l.kind === "stopped" && l.mode === "rules"));
  assert.equal(
    (t.db.prepare("SELECT COUNT(*) AS n FROM visit_extract WHERE mode = 'failed'").get() as any).n,
    3,
  );
});

test("CH-10 helpers: codes as read out, wrong tries in a window", () => {
  assert.equal(normalizeCode("482 913"), "482913");
  assert.equal(normalizeCode("482-913"), "482913");
  assert.equal(normalizeCode("48291"), null);
  assert.equal(normalizeCode("4829134"), null);
  assert.equal(normalizeCode("abcdef"), null);
  let now = 0;
  const tries = createTries(2, 1000, () => now);
  assert.equal(tries.left("a"), 2);
  assert.equal(tries.fail("a"), 1);
  assert.equal(tries.fail("a"), 0);
  assert.equal(tries.left("a"), 0);
  assert.equal(tries.left("b"), 2);
  now = 1000;
  assert.equal(tries.left("a"), 2, "the window slid");
  assert.equal(tries.size(), 0, "quiet keys are swept");
});

/** Runs `fn` with console output captured, so a test can check what was logged. */
async function logged<T>(fn: () => Promise<T>): Promise<{ out: T; text: string }> {
  const lines: string[] = [];
  const keep = { log: console.log, error: console.error };
  console.log = (...a: unknown[]) => void lines.push(a.join(" "));
  console.error = console.log;
  try {
    return { out: await fn(), text: lines.join("\n") };
  } finally {
    console.log = keep.log;
    console.error = keep.error;
  }
}

test("CH-10 ask the record in Rules mode: the passages that match, best first, each with its source", async () => {
  const s = setup();
  const { her, doc, access, sid } = await approved(s);
  const { out: a, text } = await logged(() =>
    doc.call("POST", `${access}/ask`, { question: "any GI bleed history?", lang: "en-IN" }),
  );
  assert.equal(a.status, 200, JSON.stringify(a.json));
  assert.equal(a.json.mode, "rules");
  assert.equal(a.json.unanswerable, false);
  assert.equal(a.json.answer, RULES_LEAD_IN);
  assert.deepEqual(a.json.citations, []);
  assert.equal(a.json.passages[0].chunkId, "v:v-meenakshi-1:dx:m1-dx-gastritis");
  assert.equal(a.json.passages[0].text, "Diagnosis (provisional): NSAID-related gastritis.");
  assert.ok(a.json.passages.some((p: any) => p.text.startsWith("Advice: Stop diclofenac")));
  assert.ok(a.json.passages.length <= 6);
  assert.ok(
    a.json.passages.every(
      (p: any) =>
        p.date && p.sourceKey && (p.visitId ? p.label.includes("Dr Ananya Rao") : p.itemId && p.label),
    ),
    "every passage names its source: a visit by Dr Ananya, or one of her papers",
  );
  assert.ok(!text.includes("GI bleed"), "the question is never logged");

  // In Tamil, by voice: the same passages.
  const ta = await doc.call("POST", `${access}/ask`, {
    question: "வயிற்றில் ரத்தம் வந்ததா?",
    lang: "ta-IN",
  });
  assert.equal(ta.json.passages[0].chunkId, "v:v-meenakshi-1:dx:m1-dx-gastritis");

  // Nothing in her record speaks to it: unanswerable, no passages.
  const none = await doc.call("POST", `${access}/ask`, { question: "is she on a blood thinner?" });
  assert.equal(none.status, 200);
  assert.equal(none.json.unanswerable, true);
  assert.deepEqual(none.json.passages, []);

  assert.equal((await doc.call("POST", `${access}/ask`, { question: " ? " })).status, 400);
  assert.equal((await doc.call("POST", `${access}/ask`, { question: "x".repeat(501) })).status, 400);
  assert.equal((await doc.call("POST", `${access}/ask`, { question: "knee", lang: "xx" })).status, 400);

  // Every question is in her log (never its words).
  const views = (await her.call("GET", `${shares()}/${sid}/views`)).json.views;
  assert.deepEqual(
    views.slice(0, 3).map((x: any) => x.what),
    ["ask", "ask", "ask"],
  );
  assert.ok(!JSON.stringify(views).includes("blood thinner"));

  // She stops sharing: the next question is refused.
  await her.call("POST", `${shares()}/${sid}/revoke`, {});
  const after = await doc.call("POST", `${access}/ask`, { question: "any GI bleed history?" });
  assert.equal(after.status, 403);
  assert.equal(after.json.error.code, "share_revoked");

  // Before her yes, nothing either.
  const t = setup();
  const w = await claimed(t);
  const early = await w.doc.call("POST", `${w.access}/ask`, { question: "any GI bleed history?" });
  assert.equal(early.status, 403);
  assert.equal(early.json.error.code, "share_pending");
});

test("CH-10 ask the record with an LLM: a cited answer; invented drugs, numbers, ids and quotes dropped", async () => {
  type AskArgs = { label: string; user: string; system: string; signal?: AbortSignal };
  let reply: (ps: { id: string; text: string }[]) => unknown = () => ({ unanswerable: true, sentences: [] });
  let calls = 0;
  const llm = (async (args: AskArgs) => {
    assert.equal(args.label, "ask_record");
    assert.ok(args.signal, "every call has a signal");
    assert.match(args.system, /from the numbered passages only/);
    calls++;
    const input = JSON.parse(args.user) as {
      question: string;
      audience: string;
      passages: { id: string; source: string; date: string; text: string }[];
    };
    assert.equal(input.audience, "doctor");
    assert.ok(input.passages.every((p, i) => p.id === `S${i + 1}`));
    return reply(input.passages);
  }) as unknown as FakeLlm;
  const s = setup({ LLM_MODE: "live" }, llm);
  const { doc, access } = await approved(s);
  const idOf = (ps: { id: string; text: string }[], start: string) =>
    ps.find((p) => p.text.startsWith(start))!.id;
  const QUOTE = "Stop diclofenac: it caused the stomach burning";

  reply = (ps) => {
    const adv = idOf(ps, "Advice: Stop diclofenac");
    const dx = idOf(ps, "Diagnosis (provisional): NSAID-related gastritis");
    return {
      unanswerable: false,
      sentences: [
        // Kept: grounded, cited.
        {
          text: "Diclofenac was stopped because it caused stomach burning.",
          citations: [{ id: adv, quote: QUOTE }],
        },
        // Kept: a second source.
        {
          text: "The gastritis was noted as NSAID-related.",
          citations: [{ id: dx, quote: "NSAID-related gastritis" }],
        },
        // Dropped: a drug no passage names.
        { text: "Apixaban was started after the bleed.", citations: [{ id: adv, quote: QUOTE }] },
        // Dropped: a number no passage holds.
        { text: "Diclofenac 100 mg was stopped.", citations: [{ id: adv, quote: QUOTE }] },
        // Dropped: an id that wasn't given.
        { text: "She had a GI bleed.", citations: [{ id: "S9", quote: QUOTE }] },
        // Dropped: a quote that isn't in the passage.
        {
          text: "She had melaena once.",
          citations: [{ id: dx, quote: "black stools with melaena in 2025" }],
        },
      ],
    };
  };
  const a = await doc.call("POST", `${access}/ask`, { question: "any GI bleed history?" });
  assert.equal(a.status, 200, JSON.stringify(a.json));
  assert.equal(a.json.mode, "live");
  assert.equal(a.json.unanswerable, false);
  const date = labelDate(s.repos.visits.get("v-meenakshi-1")!.visitDate);
  assert.equal(
    a.json.answer,
    `Diclofenac was stopped because it caused stomach burning [Dr Ananya Rao, ${date}]. ` +
      `The gastritis was noted as NSAID-related [Dr Ananya Rao, ${date}].`,
  );
  assert.deepEqual(
    a.json.citations.map((c: any) => [c.chunkId, c.quote]),
    [
      ["v:v-meenakshi-1:adv:m1-advice-diclofenac", QUOTE],
      ["v:v-meenakshi-1:dx:m1-dx-gastritis", "NSAID-related gastritis"],
    ],
  );
  assert.ok(!/apixaban|100 mg|melaena/i.test(a.json.answer));
  assert.ok(a.json.passages.length > 0, "the passages come with a live answer too");

  // Nothing survives the check: Rules mode, the passages are the answer.
  reply = (ps) => ({
    unanswerable: false,
    sentences: [
      { text: "Warfarin was stopped.", citations: [{ id: idOf(ps, "Advice: Stop"), quote: QUOTE }] },
    ],
  });
  const bad = (await doc.call("POST", `${access}/ask`, { question: "any GI bleed history?" })).json;
  assert.equal(bad.mode, "rules");
  assert.equal(bad.answer, RULES_LEAD_IN);
  assert.ok(bad.passages.length > 0);

  // The model says the passages don't answer it.
  reply = () => ({ unanswerable: true, sentences: [] });
  const un = (await doc.call("POST", `${access}/ask`, { question: "any knee surgery before?" })).json;
  assert.equal(un.mode, "live");
  assert.equal(un.unanswerable, true);
  assert.equal(un.answer, "");

  // The model fails: Rules mode.
  reply = () => {
    throw new LlmUnusable("no model");
  };
  const fail = (await doc.call("POST", `${access}/ask`, { question: "any GI bleed history?" })).json;
  assert.equal(fail.mode, "rules");
  assert.equal(fail.passages[0].chunkId, "v:v-meenakshi-1:dx:m1-dx-gastritis");

  // No passages: no call at all.
  const before = calls;
  const none = (await doc.call("POST", `${access}/ask`, { question: "is she on a blood thinner?" })).json;
  assert.equal(none.unanswerable, true);
  assert.equal(calls, before);
});

test("CH-10 ask: the doctor's audience leaves out what she hid; her own includes it", async () => {
  const s = setup();
  const { her, doc, access } = await approved(s);
  await her.call("PATCH", "/api/me/patients/p-meenakshi/visits/v-meenakshi-1", { hidden: true });
  const a = (await doc.call("POST", `${access}/ask`, { question: "any GI bleed history?" })).json;
  assert.ok(a.passages.every((p: any) => p.visitId !== "v-meenakshi-1"));
  assert.ok(!JSON.stringify(a).includes("gastritis"));

  const deps = { cfg: s.cfg, db: s.db, repos: s.repos, llm: null, speech: null, prompts: loadPrompts() };
  const mine = await askRecord(deps, {
    patientId: MEENAKSHI.pid,
    question: "any GI bleed history?",
    audience: "patient",
    lang: "ta-IN",
  });
  assert.equal(mine.mode, "rules");
  assert.equal(mine.passages[0]!.chunkId, "v:v-meenakshi-1:dx:m1-dx-gastritis");
  const nobody = await askRecord(deps, {
    patientId: "p-nobody",
    question: "any GI bleed history?",
    audience: "patient",
    lang: "en-IN",
  });
  assert.deepEqual(nobody, { answer: "", citations: [], mode: "rules", unanswerable: true, passages: [] });
});

/** A guest (not signed in) claims with a name and hospital, and she says yes. */
async function guestApproved(s: Setup) {
  const her = s.browser("198.51.100.21");
  await signIn(her, MEENAKSHI.phone);
  const made = await her.call("POST", shares(), {});
  const guest = s.browser("203.0.113.50");
  const claim = await guest.call("POST", "/api/record-access/claim", {
    token: made.json.token,
    guest: { name: "Dr Anitha Rao", hospital: "City Clinic, Jayanagar" },
  });
  assert.equal(claim.status, 200, JSON.stringify(claim.json));
  const sid = made.json.share.id as string;
  const yes = await her.call("POST", `${shares()}/${sid}/decide`, {
    allow: true,
    method: "tap",
    transcript: null,
    language: "ta-IN",
  });
  assert.equal(yes.status, 200);
  return { her, guest, sid, access: `/api/record-access/${claim.json.accessId}` };
}

test("CH-10 a guest adds a note: a labelled guest_note in her record (R6.2)", async () => {
  const s = setup();
  const { her, guest, sid, access } = await guestApproved(s);
  const text = "Steroid injection given in the right knee today. Review in two weeks.";
  const { out: saved, text: logs } = await logged(() => guest.call("POST", `${access}/notes`, { text }));
  assert.equal(saved.status, 201, JSON.stringify(saved.json));
  assert.deepEqual(saved.json.label, {
    key: "guest_note",
    text: "Note by Dr Anitha Rao (guest, City Clinic, Jayanagar) · not through Dictora",
  });
  assert.ok(!logs.includes("Steroid injection"), "the note is never logged");
  const row = s.db.prepare("SELECT * FROM record_item WHERE id = ?").get(saved.json.id) as any;
  assert.equal(row.patient_id, MEENAKSHI.pid);
  assert.equal(row.kind, "guest_note");
  assert.equal(row.source, "City Clinic, Jayanagar");
  assert.equal(row.author, "Dr Anitha Rao");
  assert.equal(row.text, text);
  assert.equal(row.created_by, `share:${sid}`);
  assert.equal(row.demo, 0);
  assert.equal(row.hidden, 0);
  assert.equal(row.item_date, istDay());

  // It is in her own record, with its label, and in what the doctor sees.
  const mine = await her.call("GET", "/api/me/patients/p-meenakshi/record");
  const entry = mine.json.entries.find((e: any) => e.id === saved.json.id);
  assert.equal(entry.label.key, "guest_note");
  assert.equal(entry.kind, "guest_note");
  const tl = await guest.call("GET", `${access}/timeline`);
  assert.ok(tl.json.entries.some((e: any) => e.id === saved.json.id && e.label.key === "guest_note"));
  const asked = await guest.call("POST", `${access}/ask`, { question: "any injection in the knee?" });
  assert.equal(asked.json.passages[0].itemId, saved.json.id);
  assert.equal(asked.json.passages[0].sourceKey, "guest_note");

  // Her log names it.
  const views = (await her.call("GET", `${shares()}/${sid}/views`)).json.views;
  assert.ok(views.some((v: any) => v.what === "note" && v.date === istDay()));

  assert.equal((await guest.call("POST", `${access}/notes`, { text: " " })).status, 400);
  assert.equal((await guest.call("POST", `${access}/notes`, { text: "x".repeat(4001) })).status, 400);
  // A guest can't start a consult.
  const consult = await guest.call("POST", `${access}/consult`, {});
  assert.equal(consult.status, 403);
  assert.equal(consult.json.error.code, "consult_doctor_only");
  // Ten notes an hour per share.
  for (let i = 0; i < 9; i++)
    assert.equal((await guest.call("POST", `${access}/notes`, { text: `Note ${i + 2}` })).status, 201);
  const flood = await guest.call("POST", `${access}/notes`, { text: "One too many" });
  assert.equal(flood.status, 429);
  assert.equal(flood.json.error.code, "rate_limited");
});

test("CH-10 Dr Vikram starts a consult: a Banyan Tree visit with a token from 501 (R6.1)", async () => {
  const s = setup();
  const { her, doc, access, sid } = await approved(s);
  const started = await doc.call("POST", `${access}/consult`, {});
  assert.equal(started.status, 201, JSON.stringify(started.json));
  assert.equal(started.json.tokenNo, 501);
  assert.equal(started.json.url, `/consult/?visit=${started.json.visitId}`);
  const v = s.repos.visits.get(started.json.visitId)!;
  assert.equal(v.patientId, MEENAKSHI.pid);
  assert.equal(v.hospitalId, "h-banyan");
  assert.equal(v.doctorId, "d-vikram");
  assert.equal(v.visitDate, istDay());
  assert.equal(v.status, "waiting");

  // The same day, the same open visit.
  const again = await doc.call("POST", `${access}/consult`, {});
  assert.equal(again.status, 200);
  assert.equal(again.json.visitId, started.json.visitId);

  // It is in his queue, and the consult screen opens it.
  const queue = await doc.call("GET", "/api/queue");
  assert.ok(queue.json.visits.some((q: any) => q.visit.id === started.json.visitId));
  const opened = await doc.call("GET", `/api/visits/${started.json.visitId}`);
  assert.equal(opened.status, 200);
  assert.equal(opened.json.locked, false);

  // A signed-in doctor writes in the consult, not a guest note.
  const note = await doc.call("POST", `${access}/notes`, { text: "Saw her today." });
  assert.equal(note.status, 403);
  assert.equal(note.json.error.code, "note_guest_only");

  const views = (await her.call("GET", `${shares()}/${sid}/views`)).json.views;
  assert.ok(views.some((x: any) => x.what === "consult"));

  // After she stops sharing, no new consult from the share.
  await her.call("POST", `${shares()}/${sid}/revoke`, {});
  assert.equal((await doc.call("POST", `${access}/consult`, {})).status, 403);
});

test("CH-10 panels: similar and cover behind the share check, with the doctor's hospital and procedure (R7.1)", async () => {
  const s = setup();
  const w = await claimed(s);
  assert.equal((await w.doc.call("GET", `${w.access}/similar`)).status, 403, "not before her yes");
  const { her, doc, access, sid } = await approved(setup());
  const sim = await doc.call("GET", `${access}/similar`);
  assert.equal(sim.status, 200);
  // CH-15: she hasn't answered the P5 notice yet, so the panel waits for her yes (C4).
  assert.equal(sim.json.status, "notice_pending");
  assert.equal(sim.json.audience, "doctor");
  assert.equal(sim.json.hospital.id, "h-banyan");
  const cov = await doc.call("GET", `${access}/cover?procedure=tkr&lang=en-IN`);
  assert.equal(cov.status, 200);
  // CH-13: the four answers for a knee replacement at the doctor's hospital.
  assert.equal(cov.json.status, "ok");
  assert.equal(cov.json.audience, "doctor");
  assert.equal(cov.json.hospital.id, "h-banyan");
  assert.equal(cov.json.procedure.id, "tkr");
  assert.equal(cov.json.answers.length, 4);
  assert.equal((await doc.call("GET", `${access}/cover?lang=xx`)).status, 400);
  const views = (await her.call("GET", `${shares()}/${sid}/views`)).json.views;
  assert.deepEqual(
    views.slice(0, 2).map((x: any) => x.what),
    ["cover", "similar"],
  );

  // What the panels get: the doctor's hospital (a guest: none), and the planned procedure as its id.
  const rec = demoRecord("2026-12-11");
  const doctorShare = {
    patient_id: "p-meenakshi",
    claimer_kind: "doctor" as const,
    claimer_hospital_id: "h-banyan",
  };
  assert.deepEqual(panelInput(doctorShare, rec, undefined), {
    patientId: "p-meenakshi",
    hospitalId: "h-banyan",
    procedure: "tkr",
    audience: "doctor",
    lang: "en-IN",
  });
  const guestShare = { patient_id: "p-meenakshi", claimer_kind: "guest" as const, claimer_hospital_id: null };
  assert.equal(panelInput(guestShare, rec, undefined, "ta-IN").hospitalId, null);
  assert.equal(procedureOf("TKR", rec), "tkr");
  assert.equal(procedureOf("total hip replacement", rec), "thr");
  assert.equal(procedureOf("cataract surgery", rec), "cataract surgery");
  assert.equal(
    procedureOf(undefined, { ...rec, visits: rec.visits.slice(1) }),
    null,
    "never from a diagnosis",
  );
});

test("CH-10 the record-access id is a bearer secret: request logs show it only as ***", async () => {
  const s = setup();
  const { doc, access, claim } = await approved(s);
  const aid = claim.json.accessId as string;
  const { text } = await logged(async () => {
    for (const p of ["status", "brief", "timeline"])
      assert.equal((await doc.call("GET", `${access}/${p}`)).status, 200);
  });
  assert.ok(text.includes('"path":"/api/record-access/***/brief"'), "the route stays readable");
  assert.ok(!text.includes(aid), "the access id never reaches a log line");
});
