import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { ApiError, body, createRateLimiter, deadline, type Deps } from "../http.ts";
import { clientIp, type Limits } from "../guard.ts";
import { doctorSession, requireAccess } from "../auth/guard.ts";
import { log } from "../log.ts";
import { nowIso } from "../db/repos.ts";
import { istDay } from "../../shared/time/days.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { similarPanel } from "../similar/panel.ts";
import { coverPanel } from "../cover/panel.ts";
import { sourceLabel } from "../../shared/record/provenance.ts";
import { EXTRACT_MS, liveLoops } from "../record/extract.ts";
import { briefSince } from "../record/since.ts";
import { panelInput } from "../record/panels.ts";
import { ASK_MS, askRecord } from "../record/ask.ts";
import { buildBrief } from "../../shared/record/brief.ts";
import {
  inlineType,
  itemFileRow,
  loadRecord,
  resolveDataFile,
  sharedItem,
  sharedVisit,
  timelineOf,
} from "../record/record.ts";
import {
  ANSWER_MS,
  createShares,
  createTries,
  normalizeCode,
  shareFor,
  shareNotFound,
  type Claimant,
  type ClaimOutcome,
  type ShareRow,
} from "../record/share.ts";
import type { RecordView } from "../../shared/record/view.ts";
import type { AskResult } from "../../shared/schemas/ask.ts";
import {
  AskQuestion,
  GuestNote,
  PanelQuery,
  ShareClaim,
  ShareDecision,
  type ConsultStarted,
  type GuestNoteSaved,
  type AccessStatus,
  type ClaimResult,
  type Brief,
  type ShareCreated,
  type SharedTimeline,
} from "../../shared/schemas/record.ts";

const TEN_MIN = 10 * 60_000;
const FILE_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
};
const FIFTEEN_MIN = 15 * 60_000;

/**
 * CH-10 (P4 · share and the next-doctor brief): this feature's API.
 *
 *   Her side, `/me/patients/:pid/shares…` (`requireAccess` first): create a QR and code, list, answer a
 *   claim, stop sharing, see who opened what.
 *   The doctor's side, `/record-access/…`: claim by QR token or code, then, with the access id, the share's
 *   status and (once she says yes) her record. Every record read writes a `share_view` row (R1.6).
 *
 * Logs never carry a code, a token, an access id, her words or a doctor's question (`server/app.ts` must
 * redact the access id from the request path: see the CH-10 report).
 */
export function p4ShareRoutes(d: Deps, limits: Limits): Hono {
  const r = new Hono();
  const shares = createShares(d);
  // R1.7: new codes per account; claims per client; wrong codes per client and in all.
  const createPerAccount = createRateLimiter(10, TEN_MIN);
  const claimPerClient = createRateLimiter(20, TEN_MIN);
  const wrongPerClient = createTries(5, FIFTEEN_MIN);
  const wrongAll = createTries(100, FIFTEEN_MIN);
  // R6.2: a guest's notes per share, so one access can't flood her record.
  const notesPerShare = createRateLimiter(10, 60 * 60_000);
  const hospitals = createHospitals(d.db);

  const tooMany = (what: string, seconds: number) =>
    new ApiError(
      429,
      "rate_limited",
      `Too many ${what}.`,
      "Wait a few minutes and try again.",
      {},
      { "retry-after": String(seconds) },
    );

  // ---- Her side -------------------------------------------------------------------------------

  /** The profile behind `:pid`, after the access check: hers, or family's (they may share for her). */
  const mine = (c: Context) => {
    const pid = c.req.param("pid") ?? "";
    return { pid, ...requireAccess(c, d, pid) };
  };
  const notHers = () => new ApiError(404, "not_found", "Share not found.", "Open Share again.");

  r.post("/me/patients/:pid/shares", async (c) => {
    const { pid, accountId } = mine(c);
    await body(c, z.object({}));
    if (!createPerAccount(accountId)) throw tooMany("new codes", 600);
    const created: ShareCreated = shares.create(pid, accountId);
    d.repos.audit.add(
      null,
      "share_created",
      { patientId: pid, shareId: created.share.id },
      `account:${accountId}`,
    );
    log("info", "share_created", { shareId: created.share.id });
    return c.json(created, 201);
  });

  r.get("/me/patients/:pid/shares", (c) => {
    const { pid } = mine(c);
    return c.json({ shares: shares.list(pid) });
  });

  // Her yes or no to a doctor's claim, in her language, by voice or tap (R1.3, R1.4, C4).
  r.post("/me/patients/:pid/shares/:sid/decide", async (c) => {
    const { pid, accountId, role } = mine(c);
    const input = await body(c, ShareDecision);
    const out = shares.decide(pid, c.req.param("sid"), input, { accountId, role });
    if (out === "not_found") throw notHers();
    if (out === "not_pending")
      throw new ApiError(
        409,
        "share_not_pending",
        "This share is not waiting for an answer.",
        "Open Share again to see where it stands.",
      );
    d.repos.audit.add(
      null,
      input.allow ? "share_approved" : "share_declined",
      { patientId: pid, shareId: out.id, method: input.method, role },
      `account:${accountId}`,
    );
    log("info", "share_decided", { shareId: out.id, allow: input.allow, method: input.method });
    return c.json({ share: out });
  });

  r.post("/me/patients/:pid/shares/:sid/revoke", async (c) => {
    const { pid, accountId } = mine(c);
    await body(c, z.object({}));
    const out = shares.revoke(pid, c.req.param("sid"));
    if (out === "not_found") throw notHers();
    if (out === "closed")
      throw new ApiError(409, "share_closed", "This share has already ended.", "Nothing more to stop.");
    d.repos.audit.add(null, "share_revoked", { patientId: pid, shareId: out.id }, `account:${accountId}`);
    log("info", "share_revoked", { shareId: out.id });
    return c.json({ share: out });
  });

  r.get("/me/patients/:pid/shares/:sid/views", (c) => {
    const { pid } = mine(c);
    const views = shares.views(pid, c.req.param("sid"));
    if (!views) throw notHers();
    return c.json({ views });
  });

  // ---- The doctor's side ----------------------------------------------------------------------

  /**
   * Claim by the QR token or the code (R1.2). The signed-in doctor claims as themself; anyone else types a
   * name and hospital. Claiming only asks her: nothing of hers is shown until she says yes.
   */
  r.post("/record-access/claim", async (c) => {
    const ip = clientIp(c, d.cfg.trustProxy);
    if (!claimPerClient(ip)) throw tooMany("tries", 600);
    const input = await body(c, ShareClaim);
    const signed = doctorSession(c, d);
    let who: Claimant;
    if (signed)
      who = {
        kind: "doctor",
        doctorId: signed.doctor.id,
        hospitalId: signed.hospital.id,
        name: signed.doctor.name,
        hospital: signed.hospital.name,
        specialty: signed.doctor.specialty,
      };
    else if (input.guest) who = { kind: "guest", ...input.guest };
    else
      throw new ApiError(
        400,
        "guest_required",
        "Tell her who you are first.",
        "Type your name and your hospital, or sign in as a Dictora doctor.",
      );

    let outcome: ClaimOutcome;
    if (input.token !== undefined) outcome = shares.claim({ token: input.token }, who);
    else {
      // Out of tries: even the right code is refused, so a guesser learns nothing (R1.7).
      if (wrongPerClient.left(ip) === 0 || wrongAll.left("*") === 0) throw tooMany("wrong codes", 900);
      const code = normalizeCode(input.code ?? "");
      outcome = code ? shares.claim({ code }, who) : { ok: false, reason: "not_found" };
      if (!outcome.ok && outcome.reason === "not_found") {
        wrongAll.fail("*");
        const left = wrongPerClient.fail(ip);
        throw new ApiError(
          400,
          "code_invalid",
          "That code is not right.",
          left > 0
            ? `Check the 6 digits on her phone and try again. ${left} ${left === 1 ? "try" : "tries"} left.`
            : "No tries left. Wait 15 minutes, or scan the QR code on her phone.",
          { triesLeft: left },
        );
      }
    }
    if (!outcome.ok) {
      if (outcome.reason === "not_found") throw shareNotFound();
      if (outcome.reason === "expired")
        throw new ApiError(
          409,
          "code_expired",
          "This code has expired.",
          "Ask her to tap Share again for a new code.",
        );
      throw new ApiError(
        409,
        "share_used",
        "This code was already used.",
        "Ask her to tap Share again for a new code.",
      );
    }
    d.repos.audit.add(
      null,
      "share_claimed",
      { patientId: outcome.share.patient_id, shareId: outcome.share.id, by: who.kind },
      who.kind === "doctor" ? `doctor:${who.doctorId}` : "guest",
    );
    log("info", "share_claimed", { shareId: outcome.share.id, by: who.kind });
    const res: ClaimResult = { accessId: outcome.accessId, status: outcome.share.status };
    return c.json(res);
  });

  /** Her visit today with this doctor at this hospital that is not confirmed yet (waiting or in the consult). */
  const openVisitId = (patientId: string, hospitalId: string, doctorId: string): string | null => {
    const row = d.db
      .prepare(
        `SELECT id FROM visit WHERE patient_id = ? AND hospital_id = ? AND doctor_id = ? AND visit_date = ?
           AND status IN ('waiting', 'in_consultation') ORDER BY arrived_at DESC LIMIT 1`,
      )
      .get(patientId, hospitalId, doctorId, istDay()) as { id: string } | undefined;
    return row?.id ?? null;
  };

  /**
   * Where the share stands, polled by the doctor's page while she answers. Always 200 with the state; her
   * name and age only once she has said yes (that read is logged).
   */
  r.get("/record-access/:accessId/status", (c) => {
    const s = shareFor(c, d, shares, { approved: false });
    const approved = s.status === "approved";
    const p = approved ? d.repos.patients.get(s.patient_id) : null;
    if (approved) shares.logView(s.id, "status");
    const open =
      approved && s.claimer_kind === "doctor" && s.claimer_hospital_id && s.claimer_doctor_id
        ? openVisitId(s.patient_id, s.claimer_hospital_id, s.claimer_doctor_id)
        : null;
    const openVisit = open ? d.repos.visits.get(open) : null;
    const res: AccessStatus = {
      status: s.status,
      expiresAt: approved
        ? s.expires_at
        : s.status === "claimed" && s.claimed_at
          ? new Date(Date.parse(s.claimed_at) + ANSWER_MS).toISOString()
          : null,
      claimer: shares.claimer(s)!,
      patient: p
        ? { id: p.id, name: p.name, ageYears: p.ageYears, sex: p.sex, language: p.preferredLanguage }
        : null,
      canConsult: approved && s.claimer_kind === "doctor",
      canNote: approved && s.claimer_kind === "guest",
      openVisit: openVisit ? { visitId: openVisit.id, tokenNo: openVisit.tokenNo } : null,
    };
    return c.json(res);
  });

  /** Her record as this doctor may see it: hidden visits and items left out, and counted (R2.1). */
  const visible = (s: ShareRow): RecordView => {
    const rec = loadRecord(d, s.patient_id, "doctor");
    if (!rec) throw shareNotFound();
    return rec;
  };
  const notInRecord = (what: string) =>
    new ApiError(404, "not_found", `${what} not found.`, "Go back to her record and open it again.");

  /**
   * The brief (R3): deterministic from the visible record; with an LLM key, each visit's stopped medicines
   * and watch-fors are also extracted once (grounded, cached), within 8 s, else the rules stand alone.
   */
  r.get("/record-access/:accessId/brief", async (c) => {
    const s = shareFor(c, d, shares, { approved: true });
    const rec = visible(s);
    const allow = (calls: number) => {
      try {
        limits.ai(c, calls);
        return true;
      } catch {
        return false; // over the AI limit: rules only, never a failed brief
      }
    };
    const { live, extraction } = await liveLoops(d, rec.visits, deadline(c, EXTRACT_MS), allow);
    const viewerHospital = s.claimer_kind === "doctor" ? s.claimer_hospital_id : null;
    const brief: Brief = buildBrief(rec, {
      today: istDay(),
      live,
      since: briefSince(d, rec, viewerHospital),
      extraction,
    });
    shares.logView(s.id, "brief");
    return c.json(brief);
  });

  /** Her timeline without what she hid (R2.1, R2.2): the doctor learns only how many entries are hidden. */
  r.get("/record-access/:accessId/timeline", (c) => {
    const s = shareFor(c, d, shares, { approved: true });
    const rec = visible(s);
    shares.logView(s.id, "timeline");
    const res: SharedTimeline = { entries: timelineOf(rec), hiddenCount: rec.hiddenCount };
    return c.json(res);
  });

  r.get("/record-access/:accessId/visits/:vid", (c) => {
    const s = shareFor(c, d, shares, { approved: true });
    const v = sharedVisit(visible(s), c.req.param("vid"));
    if (!v) throw notInRecord("Visit");
    shares.logView(s.id, "visit", v.id);
    return c.json(v);
  });

  r.get("/record-access/:accessId/items/:iid", (c) => {
    const s = shareFor(c, d, shares, { approved: true });
    const it = sharedItem(visible(s), c.req.param("iid"));
    if (!it) throw notInRecord("Record item");
    shares.logView(s.id, "item", it.id);
    return c.json(it);
  });

  /**
   * Ask the record (R5): the passages of her visible record that match the question; with an LLM key, an
   * English answer from those passages only, each sentence with its source, the rest dropped by the
   * verifier. One AI unit per question (also in Rules mode: it bounds the work per client). The question
   * is never logged.
   */
  r.post("/record-access/:accessId/ask", async (c) => {
    const s = shareFor(c, d, shares, { approved: true });
    const q = await body(c, AskQuestion);
    limits.ai(c);
    const res: AskResult = await askRecord(d, {
      patientId: s.patient_id,
      question: q.question,
      audience: "doctor",
      lang: q.lang ?? "en-IN",
      signal: deadline(c, ASK_MS),
    });
    shares.logView(s.id, "ask");
    return c.json(res);
  });

  // ---- Doctor B adds to the record (R6) ---------------------------------------------------------

  /**
   * A guest doctor's note (R6.2): a `guest_note` item in her record, labelled with the name and hospital the
   * guest typed, "not through Dictora" (C19). A signed-in doctor starts a consult instead. Never logged.
   */
  r.post("/record-access/:accessId/notes", async (c) => {
    const s = shareFor(c, d, shares, { approved: true });
    if (s.claimer_kind !== "guest")
      throw new ApiError(
        403,
        "note_guest_only",
        "Notes here are for doctors outside Dictora.",
        "Start a consult to add to her record.",
      );
    const input = await body(c, GuestNote);
    if (!notesPerShare(s.id)) throw tooMany("notes", 3600);
    const id = `item-${randomUUID()}`;
    const today = istDay();
    const name = s.claimer_name ?? "";
    const hospital = s.claimer_hospital ?? "";
    d.db
      .prepare(
        `INSERT INTO record_item (id, patient_id, kind, title, item_date, source, author, text, extract_mode, hidden,
           demo, created_by, created_at)
         VALUES (?, ?, 'guest_note', ?, ?, ?, ?, ?, 'none', 0, 0, ?, ?)`,
      )
      .run(
        id,
        s.patient_id,
        `Note from ${hospital}`,
        today,
        hospital,
        name,
        input.text,
        `share:${s.id}`,
        nowIso(),
      );
    d.repos.audit.add(
      null,
      "share_guest_note",
      { patientId: s.patient_id, shareId: s.id, itemId: id },
      `share:${s.id}`,
    );
    shares.logView(s.id, "note", id);
    log("info", "share_guest_note", { shareId: s.id, itemId: id });
    const res: GuestNoteSaved = {
      id,
      label: sourceLabel("guest_note", { doctor: name, hospital, date: today }),
    };
    return c.json(res, 201);
  });

  /**
   * "Start a consult" (R6.1): a visit for her at the signed-in doctor's hospital with the next token there,
   * opened in the normal consult screen (consent, read-back and confirm gates as always). Asking again the
   * same day returns the visit not yet confirmed.
   */
  r.post("/record-access/:accessId/consult", async (c) => {
    const s = shareFor(c, d, shares, { approved: true });
    const doc = s.claimer_kind === "doctor" ? doctorSession(c, d) : null;
    if (!doc)
      throw new ApiError(
        403,
        "consult_doctor_only",
        "Only a signed-in Dictora doctor can start a consult.",
        "Add a note to her record instead.",
      );
    await body(c, z.object({}));
    const today = istDay();
    const open = openVisitId(s.patient_id, doc.hospital.id, doc.doctor.id);
    const visit = open
      ? d.repos.visits.get(open)!
      : d.repos.visits.create(s.patient_id, hospitals.nextToken(doc.hospital.id, today), today, undefined, {
          hospitalId: doc.hospital.id,
          doctorId: doc.doctor.id,
        });
    if (!open) {
      d.repos.audit.add(visit.id, "share_consult", { shareId: s.id }, `doctor:${doc.doctor.id}`);
      log("info", "share_consult", { shareId: s.id, visitId: visit.id });
    }
    shares.logView(s.id, "consult", visit.id);
    const res: ConsultStarted = {
      visitId: visit.id,
      tokenNo: visit.tokenNo,
      url: `/consult/?visit=${encodeURIComponent(visit.id)}`,
    };
    return c.json(res, open ? 200 : 201);
  });

  // ---- Panels (R7.1, contracts.md) ------------------------------------------------------------

  const panels = { similar: similarPanel, cover: coverPanel } as const;
  for (const what of ["similar", "cover"] as const) {
    r.get(`/record-access/:accessId/${what}`, async (c) => {
      const s = shareFor(c, d, shares, { approved: true });
      const q = PanelQuery.safeParse({ procedure: c.req.query("procedure"), lang: c.req.query("lang") });
      if (!q.success)
        throw new ApiError(400, "invalid_query", "Invalid procedure or language.", "Check the request.");
      const input = panelInput(s, visible(s), q.data.procedure || undefined, q.data.lang);
      shares.logView(s.id, what);
      return c.json(await panels[what](d, input));
    });
  }

  /** The item's file, read under DATA_DIR only (contracts.md): images and PDFs inline, the rest downloads. */
  r.get("/record-access/:accessId/items/:iid/file", (c) => {
    const s = shareFor(c, d, shares, { approved: true });
    const it = visible(s).items.find((x) => x.id === c.req.param("iid"));
    const row = it?.hasFile ? itemFileRow(d, s.patient_id, it.id) : null;
    const path = row ? resolveDataFile(d.cfg.DATA_DIR, row.path) : null;
    if (!it || !row || !path) {
      if (row) log("warn", "record_file_refused", { itemId: it?.id });
      throw notInRecord("File");
    }
    const type = inlineType(row.mime);
    const bytes = new Uint8Array(readFileSync(path));
    shares.logView(s.id, "file", it.id);
    return c.body(bytes, 200, {
      "content-type": type ?? "application/octet-stream",
      "content-disposition": `${type ? "inline" : "attachment"}; filename="${it.id}${FILE_EXT[type ?? ""] ?? ".bin"}"`,
      "cache-control": "no-store",
    });
  });

  return r;
}
