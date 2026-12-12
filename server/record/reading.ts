import type { Context } from "hono";
import { ApiError, deadline, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { log } from "../log.ts";
import { readable, readItemFile, type ItemRow, type Items, type SessionRow } from "./items.ts";
import { readUpload } from "./read-upload.ts";
import { summariseRecording } from "./summarise-recording.ts";
import { istDay } from "../../shared/time/days.ts";
import { itemText, recordingTitle, uploadTitle, type RecordingState } from "../../shared/record/sources.ts";
import { LangCode } from "../../shared/schemas/api.ts";
import { parseExtract, type RecordExtract } from "../../shared/schemas/record-extract.ts";
import { UploadDocType, UploadMime, type ReadReason } from "../../shared/schemas/sources.ts";

/** A read stops within LLM_TIMEOUT_MS plus this: under the client's 30 s (AI_TIMEOUT_MS). */
const READ_EXTRA_MS = 2000;

type ReadingDeps = {
  d: Deps;
  limits: Limits;
  items: Items;
  /** DATA_DIR, where her files are. */
  root: string;
  /** The routes' 404 for an item that is not there. */
  itemNotFound: () => ApiError;
};

/**
 * Her items read by the LLM (CH-11): an upload read into lines, a finished recording summarised, and what
 * is kept when that can't happen: the words only. Each read is audited and logged, never with her words.
 */
export function createReading({ d, limits, items, root, itemNotFound }: ReadingDeps) {
  /** The LLM can read files and summarise words: a key, and the live mode. */
  const serverCanRead = () => d.llm !== null && d.cfg.llmMode === "live";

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
      istDay(),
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
        today: istDay(),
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

  return { serverCanRead, readGate, readFile, summarise, closeStale };
}
