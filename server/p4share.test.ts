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
  assert.deepEqual(ids.sort(), ["item-xray", "v-meenakshi-2", "v-meenakshi-3"]);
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
