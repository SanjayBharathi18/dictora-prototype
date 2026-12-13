import type { Context } from "hono";
import { ApiError, deadline, type Deps } from "../http.ts";
import { log } from "../log.ts";
import { readable, readItemFile, type ItemRow, type Items } from "./items.ts";
import { readUpload } from "./read-upload.ts";
import { istDay } from "../../shared/time/days.ts";
import { itemText, uploadTitle } from "../../shared/record/sources.ts";
import { parseExtract } from "../../shared/schemas/record-extract.ts";
import { UploadDocType, UploadMime, type ReadReason } from "../../shared/schemas/sources.ts";

/** A read stops within LLM_TIMEOUT_MS plus this: under the client's 30 s (AI_TIMEOUT_MS). */
const READ_EXTRA_MS = 2000;

type ReadingDeps = {
  d: Deps;
  items: Items;
  /** DATA_DIR, where her files are. */
  root: string;
  /** The routes' 404 for an item that is not there. */
  itemNotFound: () => ApiError;
};

/**
 * Her uploads read by the LLM: the lines printed on the paper, or `failed` when that can't happen (she
 * can try again). Each read is audited and logged, never with what was read.
 */
export function createReading({ d, items, root, itemNotFound }: ReadingDeps) {
  /** The LLM can read files: a key, and the live mode. */
  const serverCanRead = () => d.llm !== null && d.cfg.llmMode === "live";

  /** Why a read can't start: not hers to read (demo, ABHA), already read, or no key. */
  const readGate = (row: ItemRow): void => {
    if (!readable(row))
      throw new ApiError(
        409,
        "not_readable",
        "This item can't be read by AI.",
        "Demo files and ABHA records come already read.",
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

  return { serverCanRead, readGate, readFile };
}
