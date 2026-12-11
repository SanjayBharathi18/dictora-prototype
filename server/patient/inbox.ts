import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ApiError, type Deps } from "../http.ts";
import { log } from "../log.ts";
import { createThread } from "./thread.ts";
import { backTranslate, translateChecked } from "./translate.ts";
import type { Doctor } from "../../shared/schemas/platform.ts";
import {
  ReplyMode,
  type InboxItem,
  type InboxReply,
  type ReplyInput,
  type ReplyPreview,
  type ThreadMessage,
} from "../../shared/schemas/patient.ts";

/**
 * The doctor inbox (CH-12.R6): the questions forwarded to the signed-in doctor and the emergency alerts about
 * their patients. A doctor sees only rows addressed to them (others: 404). The doctor replies in English; the
 * preview shows her-language text and its back-translation, and the reply stores exactly the previewed
 * translation (an HMAC token with a per-boot secret), or the English alone.
 */

/** Per boot: a preview's token is good until the server restarts. */
const SECRET = randomBytes(32);

const tokenOf = (id: string, text: string, translated: string | null, back: string | null) =>
  createHmac("sha256", SECRET)
    .update(JSON.stringify([id, text.trim(), translated, back]))
    .digest("base64url");

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function createInbox(d: Deps) {
  const thread = createThread(d.db);

  /** One of this doctor's rows (a forward or an alert), or 404. */
  function own(doctor: Doctor, id: string): ThreadMessage {
    const m = thread.get(id);
    if (!m || (m.kind !== "forward" && m.kind !== "alert") || m.doctor?.id !== doctor.id)
      throw new ApiError(404, "not_found", "Not in your inbox.", "Reload the inbox.");
    return m;
  }

  function patientId(id: string): string {
    return thread.row(id)?.patient_id ?? "";
  }

  function toItem(m: ThreadMessage): InboxItem {
    const p = d.repos.patients.get(patientId(m.id));
    return {
      id: m.id,
      kind: m.kind === "alert" ? "alert" : "forward",
      at: m.at,
      status: m.status ?? (m.kind === "alert" ? "new" : "open"),
      patient: {
        id: p?.id ?? patientId(m.id),
        name: p?.name ?? "",
        ageYears: p?.ageYears ?? null,
        sex: p?.sex ?? null,
        language: p?.preferredLanguage ?? m.lang,
      },
      askedBy: m.by && !m.by.self ? (m.by.relation ?? "family") : null,
      text: m.text,
      lang: m.lang,
      english: m.english,
      quotes: m.sources.flatMap((s) => (s.type === "record" ? [s] : [])),
      emergency: m.emergency,
      replies: thread.children(m.id, "reply").map((r): InboxReply => ({
        id: r.id,
        at: r.at,
        text: r.text,
        translated: r.translated,
        backTranslation: r.backTranslation,
        mode: ReplyMode.safeParse(r.mode).data ?? "none",
        lang: r.lang,
      })),
      demo: m.demo,
    };
  }

  const order = (i: InboxItem) =>
    i.kind === "alert" && i.status === "new" ? 0 : i.kind === "forward" && i.status === "open" ? 1 : 2;

  return {
    /** New alerts first, then open questions, then the rest; newest first in each. */
    list(doctor: Doctor): InboxItem[] {
      const rows = d.db
        .prepare(
          "SELECT id FROM thread_message WHERE doctor_id = ? AND kind IN ('forward','alert') ORDER BY created_at DESC, rowid DESC",
        )
        .all(doctor.id) as { id: string }[];
      return rows
        .flatMap((r) => {
          const m = thread.get(r.id);
          return m ? [toItem(m)] : [];
        })
        .sort((a, b) => order(a) - order(b));
    },

    count(doctor: Doctor): number {
      return (
        d.db
          .prepare(
            `SELECT COUNT(*) AS n FROM thread_message WHERE doctor_id = ?
             AND ((kind = 'forward' AND status = 'open') OR (kind = 'alert' AND status = 'new'))`,
          )
          .get(doctor.id) as { n: number }
      ).n;
    },

    /** Her-language text of the doctor's English and its back-translation; zero keys: English only. */
    async preview(doctor: Doctor, id: string, text: string, signal: AbortSignal): Promise<ReplyPreview> {
      const m = own(doctor, id);
      const lang = d.repos.patients.get(patientId(m.id))?.preferredLanguage ?? m.lang;
      const tr = await translateChecked(d, { english: text, to: lang, signal, label: "reply" });
      const translated = tr.mode === "live" ? tr.text : null;
      const back = translated ? await backTranslate(d, translated, lang, signal) : null;
      return {
        lang,
        translated,
        backTranslation: back,
        mode: tr.mode,
        token: tokenOf(m.id, text, translated, back),
      };
    },

    /** Stores the reply for her thread: the English, and the previewed translation only with its token. */
    reply(doctor: Doctor, id: string, input: ReplyInput): InboxItem {
      const m = own(doctor, id);
      const translated = input.translated?.trim() || null;
      const back = input.backTranslation?.trim() || null;
      const machine = translated !== null || back !== null;
      if (machine || input.token) {
        if (!input.token || !sameToken(input.token, tokenOf(m.id, input.text, translated, back)))
          throw new ApiError(
            409,
            "preview_stale",
            "The reply changed after its preview.",
            "Press Preview again, then Send.",
          );
      }
      const pid = patientId(m.id);
      const lang = d.repos.patients.get(pid)?.preferredLanguage ?? m.lang;
      const mode: ReplyMode = translated ? "live" : lang === "en-IN" ? "same" : "none";
      thread.add({
        patientId: pid,
        kind: "reply",
        parentId: m.id,
        doctorId: doctor.id,
        lang,
        text: input.text.trim(),
        translated,
        backTranslation: back,
        mode,
        sources: [{ type: "doctor", doctorId: doctor.id, doctor: doctor.name }],
        meta: { method: input.source },
      });
      thread.setStatus(m.id, m.kind === "alert" ? "seen" : "replied");
      if (m.parentId) thread.setStatus(m.parentId, "replied");
      d.repos.audit.add(
        null,
        "p2_reply",
        { patientId: pid, itemId: m.id, kind: m.kind, mode, source: input.source },
        `doctor:${doctor.id}`,
      );
      log("info", "p2_reply", { kind: m.kind, mode, source: input.source });
      return toItem(thread.get(m.id) ?? m);
    },

    /** An alert read: no longer counted. */
    seen(doctor: Doctor, id: string): void {
      const m = own(doctor, id);
      if (m.kind === "alert" && m.status === "new") thread.setStatus(m.id, "seen");
      thread.markSeen(m.id);
    },
  };
}
