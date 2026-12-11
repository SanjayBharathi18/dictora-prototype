import { Hono, type Context } from "hono";
import { randomUUID } from "node:crypto";
import { ApiError, body, createRateLimiter, deadline, type Deps } from "../http.ts";
import { clientIp, type Limits } from "../guard.ts";
import { requireAccess } from "../auth/guard.ts";
import { createAccounts } from "../platform/accounts.ts";
import { todayIst } from "../db/repos.ts";
import { log } from "../log.ts";
import {
  addDemoItem,
  createItems,
  dataRootOf,
  demoDocOf,
  demoPaper,
  filePathFor,
  itemSummary,
  itemView,
  readable,
  readItemFile,
  removeItemFile,
  writeItemFile,
  type ItemRow,
  type SessionRow,
} from "../record/items.ts";
import { readUpload } from "../record/read-upload.ts";
import { abhaStatus, linkAbha } from "../record/abha-demo.ts";
import { summariseRecording } from "../record/summarise-recording.ts";
import { DEMO_PICKER } from "../../shared/record/demo-files.ts";
import {
  isPastDate,
  itemText,
  maskAbha,
  normalizeAbha,
  pdfPageCount,
  recordingTitle,
  sniffMime,
  transcriptText,
  uploadTitle,
  type RecordingState,
} from "../../shared/record/sources.ts";
import { LangCode } from "../../shared/schemas/api.ts";
import { parseExtract, type RecordExtract } from "../../shared/schemas/record-extract.ts";
import type { Profile } from "../../shared/schemas/platform.ts";
import {
  AbhaLinkInput,
  DemoFileInput,
  MAX_PDF_PAGES,
  MAX_UPLOAD_BASE64,
  MAX_UPLOAD_BYTES,
  RecordingFinish,
  RecordingLines,
  RecordingStart,
  UploadDocType,
  UploadInput,
  UploadMime,
  type ReadReason,
} from "../../shared/schemas/sources.ts";

/** Her own uploads per profile: enough for a life's papers, not a disk-filler. */
export const MAX_UPLOADS = 50;

/** A read stops within LLM_TIMEOUT_MS plus this: under the client's 30 s (AI_TIMEOUT_MS). */
const READ_EXTRA_MS = 2000;

/** The most words one recording keeps: about three hours of talk. */
export const MAX_TRANSCRIPT_CHARS = 200_000;

/**
 * CH-11: the sources of her record. Uploads (photo or PDF, read by AI when there is a key), demo files,
 * ABHA (demo) and her own recordings of a visit. Every `/me/patients/:pid/*` route calls `requireAccess`
 * first, so family can add papers too; hiding stays hers (CH-09's PATCH, self only, C18).
 */
export function p4SourcesRoutes(d: Deps, limits: Limits): Hono {
  const r = new Hono();
  const accounts = createAccounts(d.db);
  const items = createItems(d.db);
  const root = dataRootOf(d.db);

  /** The LLM can read files and summarise words: a key, and the live mode. */
  const serverCanRead = () => d.llm !== null && d.cfg.llmMode === "live";

  const perClient = (limit: number, windowMs: number, what: string) => {
    const allow = createRateLimiter(limit, windowMs);
    return (c: Context): void => {
      if (!allow(clientIp(c, d.cfg.trustProxy)))
        throw new ApiError(429, "rate_limited", `Too many ${what}.`, "Wait a few minutes and try again.");
    };
  };
  const uploadLimit = perClient(20, 10 * 60_000, "uploads");
  const demoLimit = perClient(30, 10 * 60_000, "demo files");
  const abhaLimit = perClient(10, 10 * 60_000, "ABHA links");
  const recordingLimit = perClient(20, 10 * 60_000, "recordings");
  const linesLimit = perClient(600, 10 * 60_000, "recording updates");

  /** The profile behind `:pid`, after the access check (401, then 403). */
  const access = (c: Context): { accountId: string; profile: Profile } => {
    const pid = c.req.param("pid") ?? "";
    const { accountId } = requireAccess(c, d, pid);
    return { accountId, profile: accounts.profile(accountId, pid)! };
  };

  /** `?lang=` when given (400 if unknown), else the account's own language, else hers (as CH-09). */
  const langOf = (c: Context, accountId: string, p: Profile): LangCode => {
    const q = c.req.query("lang");
    if (q) {
      const l = LangCode.safeParse(q);
      if (!l.success)
        throw new ApiError(400, "invalid_query", "Unknown language.", "Pick a language from the list.");
      return l.data;
    }
    const a = accounts.get(accountId);
    return (a ? accounts.out(a).uiLanguage : null) ?? p.language;
  };

  const itemNotFound = () =>
    new ApiError(404, "not_found", "Record item not found.", "Go back to the record and open it again.");

  const item = (p: Profile, itemId: string): ItemRow => {
    const row = items.get(p.patientId, itemId);
    if (!row) throw itemNotFound();
    return row;
  };

  const view = (row: ItemRow, lang: LangCode) => {
    const v = itemView(row, { lang, serverCanRead: serverCanRead(), session: items.session(row.id) });
    if (!v) throw itemNotFound();
    return v;
  };

  // R1.2: the file is checked by its bytes, stored under DATA_DIR and kept "not read" until it is read.
  r.post("/me/patients/:pid/uploads", async (c) => {
    const { accountId, profile } = access(c);
    uploadLimit(c);
    const tooLarge = () =>
      new ApiError(
        413,
        "file_too_large",
        "That file is larger than 6 MB.",
        "Take a photo of each page instead, or send a smaller PDF.",
      );
    // Said before the body is read: a file over 6 MB is "too large", not an invalid field.
    if (Number(c.req.header("content-length") ?? 0) > MAX_UPLOAD_BASE64 + 4096) throw tooLarge();
    const input = await body(c, UploadInput);
    const bytes = Buffer.from(input.data, "base64");
    if (bytes.length > MAX_UPLOAD_BYTES) throw tooLarge();
    const mime = sniffMime(bytes);
    if (!mime)
      throw new ApiError(
        415,
        "unsupported_file",
        "That file is not a photo or a PDF.",
        "Send a photo (JPEG, PNG or WebP) or a PDF.",
      );
    const pages = mime === "application/pdf" ? pdfPageCount(bytes) : 1;
    if (pages !== null && pages > MAX_PDF_PAGES)
      throw new ApiError(
        422,
        "too_many_pages",
        `That PDF has ${pages} pages. The most is ${MAX_PDF_PAGES}.`,
        "Send the pages that matter as photos, or a shorter PDF.",
        { pages, maxPages: MAX_PDF_PAGES },
      );
    if (items.uploadCount(profile.patientId) >= MAX_UPLOADS)
      throw new ApiError(
        409,
        "too_many_uploads",
        `This record already holds ${MAX_UPLOADS} uploads.`,
        "Hide or keep the ones you have; more can't be added here yet.",
      );
    const id = `ri-${randomUUID()}`;
    const rel = filePathFor(id, mime);
    try {
      writeItemFile(root, rel, bytes);
    } catch (err) {
      log("error", "upload_write_failed", { message: err instanceof Error ? err.message : String(err) });
      throw new ApiError(500, "storage_failed", "The file could not be saved.", "Try again in a moment.");
    }
    const date = input.date && isPastDate(input.date, todayIst()) ? input.date : null;
    const title = uploadTitle(input.docType, mime, "not_read");
    let row: ItemRow;
    try {
      row = items.insert({
        id,
        patientId: profile.patientId,
        kind: "upload",
        title,
        date,
        source: "ai_read_upload",
        author: null,
        filePath: rel,
        mime,
        pages,
        text: null,
        // Not read yet: what she said the paper is, and no lines (extract_mode none, contracts.md).
        extract: { docType: input.docType, title, date, facility: null, author: null, lines: [] },
        extractMode: "none",
        demo: false,
        createdBy: accountId,
      });
    } catch (err) {
      removeItemFile(root, rel);
      throw err;
    }
    d.repos.audit.add(
      null,
      "record_upload",
      { patientId: profile.patientId, itemId: id, mime, pages, bytes: bytes.length },
      `account:${accountId}`,
    );
    log("info", "upload_stored", { mime, pages, bytes: bytes.length });
    return c.json({ item: view(row, langOf(c, accountId, profile)) }, 201);
  });

  // R5.1: her items (uploads, ABHA records, recordings, guest notes), newest first, without their lines.
  r.get("/me/patients/:pid/items", (c) => {
    const { accountId, profile } = access(c);
    const lang = langOf(c, accountId, profile);
    const list = items.list(profile.patientId).flatMap((row) => {
      const s = itemSummary(row, { lang, serverCanRead: serverCanRead(), session: items.session(row.id) });
      return s ? [s] : [];
    });
    return c.json({ items: list, canRead: serverCanRead() });
  });

  // R5.2: one item, with what was read from it and its source label.
  r.get("/me/patients/:pid/items/:iid", (c) => {
    const { accountId, profile } = access(c);
    return c.json(view(item(profile, c.req.param("iid")), langOf(c, accountId, profile)));
  });

  // R1.6: the file itself, only to a session that can see the item.
  r.get("/me/patients/:pid/items/:iid/file", (c) => {
    const { profile } = access(c);
    const row = item(profile, c.req.param("iid"));
    if (!row.file_path) throw itemNotFound();
    let bytes = readItemFile(root, row.file_path);
    if (!bytes && row.demo === 1) {
      // A demo paper is made from its document, so a missing one is made again.
      const doc = demoDocOf(parseExtract(row.extract_json));
      const patient = d.repos.patients.get(profile.patientId);
      if (doc && patient && row.item_date) {
        const svg = demoPaper(doc, row.item_date, patient, todayIst());
        try {
          writeItemFile(root, row.file_path, svg);
        } catch {
          // served from memory this time
        }
        bytes = Buffer.from(svg, "utf8");
      }
    }
    if (!bytes)
      throw new ApiError(
        404,
        "file_missing",
        "The file of this item is missing.",
        "Upload the paper again; what was read from it is kept.",
      );
    const ext = row.file_path.split(".").pop() ?? "bin";
    return c.body(new Uint8Array(bytes), 200, {
      "content-type": row.mime ?? "application/octet-stream",
      "content-length": String(bytes.length),
      "content-disposition": `inline; filename="${row.id}.${ext}"`,
      "cache-control": "private, no-store",
    });
  });

  // R2.2: "Try a demo file": a fictional paper, already read, marked demo (demo mode only).
  r.post("/me/patients/:pid/demo-files", async (c) => {
    const { accountId, profile } = access(c);
    if (!d.cfg.DEMO_MODE)
      throw new ApiError(404, "not_found", "Demo files are off.", "Set DEMO_MODE=on to try them.");
    demoLimit(c);
    const { key } = await body(c, DemoFileInput);
    if (!DEMO_PICKER.includes(key))
      throw new ApiError(
        400,
        "invalid_body",
        "That is not one of the demo files to try.",
        "Pick one from the list.",
      );
    const lang = langOf(c, accountId, profile);
    // One of each: trying the same file again opens the one she has.
    const have = items
      .list(profile.patientId)
      .find(
        (row) =>
          row.demo === 1 && row.kind === "upload" && demoDocOf(parseExtract(row.extract_json))?.key === key,
      );
    if (have) return c.json({ item: view(have, lang), existing: true });
    const patient = d.repos.patients.get(profile.patientId);
    if (!patient) throw itemNotFound();
    const row = addDemoItem(items, root, {
      key,
      patientId: profile.patientId,
      patient,
      createdBy: accountId,
      today: todayIst(),
    });
    d.repos.audit.add(
      null,
      "record_demo_file",
      { patientId: profile.patientId, itemId: row.id, key },
      `account:${accountId}`,
    );
    return c.json({ item: view(row, lang), existing: false }, 201);
  });

  // R3: ABHA (demo). Never a real ABDM connection: demo mode only, every record labelled demo.
  r.get("/me/patients/:pid/abha", (c) => {
    const { profile } = access(c);
    return c.json(abhaStatus(d.db, profile.patientId, d.cfg.DEMO_MODE));
  });

  r.post("/me/patients/:pid/abha", async (c) => {
    const { accountId, profile } = access(c);
    if (!d.cfg.DEMO_MODE)
      throw new ApiError(
        503,
        "abha_unavailable",
        "ABHA linking is not available: Dictora has no ABDM connection.",
        "Upload a photo of the paper instead.",
      );
    abhaLimit(c);
    const digits = normalizeAbha((await body(c, AbhaLinkInput)).abhaNumber);
    if (!digits)
      throw new ApiError(
        400,
        "invalid_abha",
        "An ABHA number has 14 digits.",
        "Type the 14 digits, e.g. 91-1234-5678-9012.",
      );
    const patient = d.repos.patients.get(profile.patientId);
    if (!patient) throw itemNotFound();
    const lang = langOf(c, accountId, profile);
    const { imported, items: rows } = linkAbha(d.db, root, {
      patientId: profile.patientId,
      patient,
      masked: maskAbha(digits),
      linkedBy: accountId,
      today: todayIst(),
    });
    // The number itself is never stored or logged: only its last 4 digits, in the link.
    d.repos.audit.add(
      null,
      "abha_linked",
      { patientId: profile.patientId, demo: true, imported },
      `account:${accountId}`,
    );
    log("info", "abha_linked", { demo: true, imported });
    return c.json({
      status: abhaStatus(d.db, profile.patientId, d.cfg.DEMO_MODE),
      imported,
      items: rows.flatMap((row) => {
        const v = itemSummary(row, { lang, serverCanRead: serverCanRead(), session: null });
        return v ? [v] : [];
      }),
    });
  });

  /** Why a read can't start: not hers to read (demo, ABHA, an open recording), already read, or no key. */
  const readGate = (row: ItemRow): void => {
    if (!readable(row, items.session(row.id)))
      throw new ApiError(
        409,
        "not_readable",
        "This item can't be read by AI.",
        "Demo files and ABHA records come already read; a recording is summarised when it ends.",
      );
    if (row.extract_mode === "live")
      throw new ApiError(
        409,
        "already_read",
        "This item has been read already.",
        "Open it to see what was read.",
      );
    if (!serverCanRead())
      throw new ApiError(
        503,
        "llm_unavailable",
        "Not read: AI reading needs a key.",
        "The file is kept. It can be read once the server has an AI key.",
      );
  };

  /** Reads her upload with the LLM: `live`, or `failed` with its reason (she can try again). */
  const readFile = async (
    c: Context,
    accountId: string,
    pid: string,
    row: ItemRow,
  ): Promise<{ after: ItemRow | null; reason: ReadReason | null }> => {
    const signal = deadline(c, d.cfg.LLM_TIMEOUT_MS + READ_EXTRA_MS);
    const mime = UploadMime.safeParse(row.mime);
    if (!mime.success) throw itemNotFound();
    const bytes = readItemFile(root, row.file_path ?? "");
    if (!bytes)
      throw new ApiError(404, "file_missing", "The file of this item is missing.", "Upload the paper again.");
    const before = parseExtract(row.extract_json);
    const said = UploadDocType.safeParse(before?.docType);
    const docType = said.success ? said.data : "other";
    const out = await readUpload(
      d.llm!,
      { bytes, mime: mime.data, docType, pages: row.pages },
      todayIst(),
      signal,
    );
    let after: ItemRow | null;
    if (out.ok) {
      after = items.update(pid, row.id, {
        title: out.extract.title,
        item_date: out.extract.date ?? row.item_date,
        author: out.extract.author,
        text: itemText(out.extract),
        extract: out.extract,
        extract_mode: "live",
      });
    } else {
      const title = uploadTitle(docType, mime.data, "failed");
      after = items.update(pid, row.id, {
        title,
        extract: { docType, title, date: row.item_date, facility: null, author: null, lines: [] },
        extract_mode: "failed",
      });
    }
    const result = out.ok
      ? { mode: "live", lines: out.extract.lines.length }
      : { mode: "failed", reason: out.reason };
    d.repos.audit.add(
      null,
      "record_read",
      { patientId: pid, itemId: row.id, ...result },
      `account:${accountId}`,
    );
    log("info", "upload_read", result);
    return { after, reason: out.ok ? null : out.reason };
  };

  /** A recording's extract with no lines (not summarised, or the summary failed): its title and place. */
  const wordsOnly = (row: ItemRow, session: SessionRow, title: string): RecordExtract => ({
    docType: "visit_recording",
    title: title.slice(0, 120),
    date: row.item_date,
    facility: session.place?.slice(0, 120) ?? null,
    author: null,
    lines: [],
  });

  /**
   * Her finished recording: summarised when the server can (`live`, or `failed` with its reason), else
   * kept as words only (`none`, "not summarised"; the item shows "Browser mic" or "Cloud speech").
   */
  const summarise = async (
    c: Context,
    accountId: string,
    pid: string,
    row: ItemRow,
    session: SessionRow,
  ): Promise<{ after: ItemRow | null; reason: ReadReason | null }> => {
    const title = (state: RecordingState) => recordingTitle(session.doctor, session.place, state);
    if (!serverCanRead()) {
      const t = title("not_summarised");
      return {
        after: items.update(pid, row.id, {
          title: t,
          extract: wordsOnly(row, session, t),
          extract_mode: "none",
        }),
        reason: null,
      };
    }
    const failed = (reason: ReadReason) => {
      const t = title("summary_failed");
      d.repos.audit.add(
        null,
        "recording_summary",
        { patientId: pid, itemId: row.id, mode: "failed", reason },
        `account:${accountId}`,
      );
      log("info", "recording_summary", { mode: "failed", reason });
      return {
        after: items.update(pid, row.id, {
          title: t,
          extract: wordsOnly(row, session, t),
          extract_mode: "failed",
        }),
        reason,
      };
    };
    try {
      limits.ai(c);
    } catch {
      return failed("busy");
    }
    const lang = LangCode.safeParse(session.language);
    const out = await summariseRecording(
      d.llm!,
      row.text ?? "",
      {
        language: lang.success ? lang.data : "en-IN",
        title: title("summarised"),
        date: row.item_date,
        place: session.place,
        today: todayIst(),
      },
      deadline(c, d.cfg.LLM_TIMEOUT_MS + READ_EXTRA_MS),
    );
    if (!out.ok) return failed(out.reason);
    d.repos.audit.add(
      null,
      "recording_summary",
      { patientId: pid, itemId: row.id, mode: "live", lines: out.extract.lines.length, dropped: out.dropped },
      `account:${accountId}`,
    );
    log("info", "recording_summary", { mode: "live", lines: out.extract.lines.length, dropped: out.dropped });
    return {
      after: items.update(pid, row.id, {
        title: title("summarised"),
        extract: out.extract,
        extract_mode: "live",
      }),
      reason: null,
    };
  };

  // R1.3, R1.5, R4.4: read her upload, or summarise her finished recording, again after a failure.
  r.post("/me/patients/:pid/items/:iid/read", async (c) => {
    const { accountId, profile } = access(c);
    const row = item(profile, c.req.param("iid"));
    readGate(row);
    const lang = langOf(c, accountId, profile);
    const session = items.session(row.id);
    if (row.kind === "recording" && session) {
      const out = await summarise(c, accountId, profile.patientId, row, session);
      return c.json({ item: view(out.after ?? row, lang), reason: out.reason });
    }
    limits.ai(c);
    const out = await readFile(c, accountId, profile.patientId, row);
    return c.json({ item: view(out.after ?? row, lang), reason: out.reason });
  });

  /** Her recording behind `:iid`, with its consent and progress. */
  const recording = (p: Profile, itemId: string): { row: ItemRow; session: SessionRow } => {
    const row = item(p, itemId);
    const session = items.session(row.id);
    if (row.kind !== "recording" || !session) throw itemNotFound();
    return { row, session };
  };

  /** A recording left open (a closed tab, a dead phone) ends: kept as words only, or gone if it has none. */
  const closeStale = (pid: string, session: SessionRow): void => {
    const row = items.get(pid, session.item_id);
    if (!row) return;
    if (session.line_count === 0 || !row.text?.trim()) {
      items.remove(pid, row.id);
      return;
    }
    items.finishRecording(session, null);
    const t = recordingTitle(session.doctor, session.place, "not_summarised");
    items.update(pid, row.id, { title: t, extract: wordsOnly(row, session, t), extract_mode: "none" });
  };

  // R4.1: the doctor's yes (her tap) and her own yes come first (C4); then the recording item opens.
  r.post("/me/patients/:pid/recordings", async (c) => {
    const { accountId, profile } = access(c);
    recordingLimit(c);
    const input = await body(c, RecordingStart);
    if (!input.consent.doctorAgreed || !input.consent.given)
      throw new ApiError(
        400,
        "consent_required",
        "Recording needs the doctor's yes and her own yes.",
        "Ask the doctor first. Then she says yes, or taps Yes.",
      );
    const pid = profile.patientId;
    for (const open of items.openSessions(pid)) closeStale(pid, open);
    const doctor = input.doctor || null;
    const place = input.place || null;
    const row = items.startRecording(
      {
        patientId: pid,
        kind: "recording",
        title: recordingTitle(doctor, place, "open"),
        date: todayIst(),
        source: "patient_recording",
        author: null,
        filePath: null,
        mime: null,
        pages: null,
        text: null,
        extract: null,
        extractMode: "none",
        demo: false,
        createdBy: accountId,
      },
      {
        consentMethod: input.consent.method,
        consentTranscript: input.consent.transcript,
        consentLanguage: input.consent.language,
        byAccount: accountId,
        language: input.language,
        stt: input.stt,
        doctor,
        place,
      },
    );
    // Her words of consent stay in recording_session; the audit keeps how and in which language.
    d.repos.audit.add(
      null,
      "recording_consent",
      {
        patientId: pid,
        itemId: row.id,
        doctorAgreed: true,
        given: true,
        method: input.consent.method,
        language: input.consent.language,
      },
      `account:${accountId}`,
    );
    log("info", "recording_started", { stt: input.stt, consent: input.consent.method });
    return c.json({ item: view(row, langOf(c, accountId, profile)) }, 201);
  });

  // R4.3: her words arrive in numbered batches while she records; a batch sent twice is kept once.
  r.post("/me/patients/:pid/recordings/:iid/lines", async (c) => {
    const { profile } = access(c);
    linesLimit(c);
    const input = await body(c, RecordingLines);
    const { row, session } = recording(profile, c.req.param("iid"));
    if (session.status !== "recording")
      throw new ApiError(409, "recording_closed", "This recording has ended.", "Start a new recording.");
    if (input.seq <= session.last_seq)
      return c.json({ ok: true, lineCount: session.line_count, duplicate: true });
    const add = transcriptText(input.lines);
    const text = [row.text ?? "", add].filter(Boolean).join("\n");
    if (text.length > MAX_TRANSCRIPT_CHARS)
      throw new ApiError(
        413,
        "recording_too_long",
        "This recording is as long as one can be.",
        "Stop it here; start a new one if the visit goes on.",
      );
    items.appendWords(session, { seq: input.seq, stt: input.stt, text, lines: input.lines.length });
    return c.json({ ok: true, lineCount: session.line_count + input.lines.length, duplicate: false });
  });

  // R4.3, R4.4: she stops. No words: nothing is kept. Else it is summarised, or kept as words only.
  r.post("/me/patients/:pid/recordings/:iid/finish", async (c) => {
    const { accountId, profile } = access(c);
    const { durationSec } = await body(c, RecordingFinish);
    const { row, session } = recording(profile, c.req.param("iid"));
    const lang = langOf(c, accountId, profile);
    const pid = profile.patientId;
    if (session.status === "done") return c.json({ item: view(row, lang), discarded: false, reason: null });
    if (session.line_count === 0 || !row.text?.trim()) {
      items.remove(pid, row.id);
      d.repos.audit.add(
        null,
        "recording_discarded",
        { patientId: pid, itemId: row.id },
        `account:${accountId}`,
      );
      return c.json({ item: null, discarded: true, reason: null });
    }
    items.finishRecording(session, durationSec);
    const out = await summarise(c, accountId, pid, items.get(pid, row.id) ?? row, {
      ...session,
      status: "done",
    });
    return c.json({ item: view(out.after ?? row, lang), discarded: false, reason: out.reason });
  });

  return r;
}
