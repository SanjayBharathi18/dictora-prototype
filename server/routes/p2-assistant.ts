import { Hono, type Context } from "hono";
import { ApiError, body, deadline, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { requireAccess, requireDoctor } from "../auth/guard.ts";
import { createAccounts } from "../platform/accounts.ts";
import { createAssistant, type Asker } from "../patient/assistant.ts";
import { createEducation } from "../patient/education.ts";
import { createInbox } from "../patient/inbox.ts";
import { LangCode } from "../../shared/schemas/api.ts";
import {
  AskInput,
  EducationInput,
  FeelingInput,
  ReplyInput,
  ReplyPreviewInput,
  type AskReply,
  type InboxResponse,
  type RepliesResponse,
  type ThreadResponse,
} from "../../shared/schemas/patient.ts";

/** Room for the speech service, the intent call, the ask engine and a translation, each under its own timeout. */
const ASK_MS = 45_000;
/** MedlinePlus (5 s), the summary and its translation. */
const EDUCATION_MS = 35_000;
/** A translation and its back-translation. */
const PREVIEW_MS = 30_000;

/**
 * CH-12 (P2 · talk to my prescription): her questions to the assistant, and the doctor inbox. Every
 * `/me/patients/:pid/*` route calls `requireAccess` first (401, then 403).
 */
export function p2AssistantRoutes(d: Deps, limits: Limits): Hono {
  const r = new Hono();
  const accounts = createAccounts(d.db);
  const assistant = createAssistant(d);
  const education = createEducation(d);
  const inbox = createInbox(d);

  /** Who asks, for whom, and the language she reads: `?lang=`, else the account's, else her own. */
  const asker = (c: Context, signal: AbortSignal = c.req.raw.signal): Asker => {
    const pid = c.req.param("pid") ?? "";
    const { accountId } = requireAccess(c, d, pid);
    const profile = accounts.profile(accountId, pid);
    const q = c.req.query("lang");
    let lang: LangCode;
    if (q) {
      const l = LangCode.safeParse(q);
      if (!l.success)
        throw new ApiError(400, "invalid_query", "Unknown language.", "Pick a language from the list.");
      lang = l.data;
    } else {
      const a = accounts.get(accountId);
      lang = (a ? accounts.out(a).uiLanguage : null) ?? profile?.language ?? d.cfg.DEFAULT_PATIENT_LANGUAGE;
    }
    return { patientId: pid, accountId, lang, signal, spend: () => limits.ai(c) };
  };

  r.get("/me/patients/:pid/thread", (c) => {
    const who = asker(c);
    const out: ThreadResponse = assistant.view(who.patientId);
    return c.json(out);
  });

  // Her question, by voice or typed (Wispr Flow too). Emergency rules run before any limit or AI.
  r.post("/me/patients/:pid/ask", async (c) => {
    const who = asker(c, deadline(c, ASK_MS));
    const input = await body(c, AskInput);
    const out: AskReply = await assistant.ask(who, input);
    return c.json(out);
  });

  // Her yes or no to "Search trusted health sites?" (asked each time).
  r.post("/me/patients/:pid/thread/:qid/education", async (c) => {
    const who = asker(c, deadline(c, EDUCATION_MS));
    const input = await body(c, EducationInput);
    const out: RepliesResponse = { replies: await education.answer(who, c.req.param("qid"), input) };
    return c.json(out);
  });

  r.post("/me/patients/:pid/thread/:qid/forward", (c) => {
    const who = asker(c);
    const out: RepliesResponse = { replies: assistant.forwardOffered(who, c.req.param("qid")) };
    return c.json(out);
  });

  r.post("/me/patients/:pid/thread/:mid/seen", (c) => {
    const who = asker(c);
    assistant.seen(who.patientId, c.req.param("mid"));
    return c.json({ ok: true });
  });

  r.post("/me/patients/:pid/feelings", async (c) => {
    const who = asker(c);
    const input = await body(c, FeelingInput);
    return c.json({ ok: true, id: assistant.feeling(who, input) });
  });

  // ── The doctor inbox: the signed-in demo doctor's forwards and alerts (401 without one) ──
  r.get("/doctor/inbox", (c) => {
    const { doctor } = requireDoctor(c, d);
    const out: InboxResponse = { items: inbox.list(doctor) };
    return c.json(out);
  });

  r.get("/doctor/inbox/count", (c) => {
    const { doctor } = requireDoctor(c, d);
    return c.json({ open: inbox.count(doctor) });
  });

  r.post("/doctor/inbox/:id/preview", async (c) => {
    const { doctor } = requireDoctor(c, d);
    const input = await body(c, ReplyPreviewInput);
    limits.ai(c);
    return c.json(await inbox.preview(doctor, c.req.param("id"), input.text, deadline(c, PREVIEW_MS)));
  });

  r.post("/doctor/inbox/:id/reply", async (c) => {
    const { doctor } = requireDoctor(c, d);
    const input = await body(c, ReplyInput);
    return c.json({ item: inbox.reply(doctor, c.req.param("id"), input) });
  });

  r.post("/doctor/inbox/:id/seen", (c) => {
    const { doctor } = requireDoctor(c, d);
    inbox.seen(doctor, c.req.param("id"));
    return c.json({ ok: true });
  });

  return r;
}
