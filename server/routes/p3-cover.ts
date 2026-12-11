import { Hono, type Context } from "hono";
import { z } from "zod";
import { ApiError, body, deadline, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { requireAccess } from "../auth/guard.ts";
import { createAccounts } from "../platform/accounts.ts";
import { createCover } from "../cover/pmjay.ts";
import { parseCoverLlm, readCard } from "../cover/read-card.ts";
import { log } from "../log.ts";
import { parseCover } from "../../shared/cover/parse-cover.ts";
import { LangCode } from "../../shared/schemas/api.ts";
import { CardImage, CardInput, ParseInput, type ParseResult } from "../../shared/schemas/cover.ts";

/**
 * CH-13 (P3 · is it covered here): the patient app's API. Owned by CH-13. Mounted once under `/api` by
 * `server/app.ts`. Every route calls `requireAccess` first (401, then 403); family may use all of them (R2.5).
 *
 *   GET  /me/patients/:pid/cover/start      hospitals, procedures, the planned one, her card, her age
 *   GET  /me/patients/:pid/cover            the four answers (?hospital=&procedure=&lang=)
 *   POST /me/patients/:pid/cover/parse      her words → a card: rules, then the LLM
 *   POST /me/patients/:pid/cover/card/read  a card photo → scheme, name, last 4 (LLM only)
 *   PUT  /me/patients/:pid/cover/card       save her card after her yes
 *   POST /me/patients/:pid/cover/card/remove
 *
 * Her words, the photo and any card number are never logged: the log has the route, the mode and whether a
 * card was found.
 */

/** The LLM step for her words: within the default budget's first model and one fallback. */
const PARSE_MS = 8000;

const AnswerQuery = z.object({
  hospital: z.string().trim().min(1).max(64).optional(),
  procedure: z.string().trim().min(1).max(200).optional(),
});

export function p3CoverRoutes(d: Deps, limits: Limits): Hono {
  const r = new Hono();
  const cover = createCover(d);
  const accounts = createAccounts(d.db);

  const access = (c: Context): { accountId: string; patientId: string } => {
    const patientId = c.req.param("pid") ?? "";
    const { accountId } = requireAccess(c, d, patientId);
    return { accountId, patientId };
  };

  /** `?lang=` when given (400 if unknown), else the account's own language, else hers. */
  const langOf = (c: Context, accountId: string, patientId: string): LangCode => {
    const q = c.req.query("lang");
    if (q) {
      const l = LangCode.safeParse(q);
      if (!l.success)
        throw new ApiError(400, "invalid_query", "Unknown language.", "Pick a language from the list.");
      return l.data;
    }
    const a = accounts.get(accountId);
    return (
      (a ? accounts.out(a).uiLanguage : null) ?? accounts.profile(accountId, patientId)?.language ?? "en-IN"
    );
  };

  r.get("/me/patients/:pid/cover/start", (c) => {
    const { accountId, patientId } = access(c);
    return c.json(cover.start(patientId, langOf(c, accountId, patientId), accountId));
  });

  r.get("/me/patients/:pid/cover", (c) => {
    const { accountId, patientId } = access(c);
    const lang = langOf(c, accountId, patientId);
    const q = AnswerQuery.safeParse({
      hospital: c.req.query("hospital"),
      procedure: c.req.query("procedure"),
    });
    if (!q.success)
      throw new ApiError(400, "invalid_query", "That hospital or operation is not valid.", "Pick it again.");
    if (q.data.hospital && !cover.hospital(q.data.hospital))
      throw new ApiError(404, "not_found", "Hospital not found.", "Pick a hospital from the list.");
    return c.json(
      cover.answer({
        patientId,
        hospitalId: q.data.hospital ?? null,
        asked: q.data.procedure ?? null,
        audience: "patient",
        lang,
        readerAccountId: accountId,
      }),
    );
  });

  // Her words: the rules at once; the LLM only when they found nothing and a key exists (R2.3).
  r.post("/me/patients/:pid/cover/parse", async (c) => {
    access(c);
    const input = await body(c, ParseInput);
    const rules = parseCover(input.text);
    let out: ParseResult = { ...rules, mode: rules.scheme ? "rules" : "none" };
    if (!rules.scheme && d.llm) {
      limits.ai(c);
      const live = await parseCoverLlm(d, input.text, input.lang, deadline(c, PARSE_MS));
      if (live?.scheme) out = { scheme: live.scheme, last4: live.last4 ?? rules.last4, mode: "live" };
    }
    log("info", "cover_parse", { mode: out.mode, found: out.scheme !== null });
    return c.json(out);
  });

  // A photo of her card (R2.1): read by the LLM, the number cut to its last 4, the photo dropped.
  r.post("/me/patients/:pid/cover/card/read", async (c) => {
    access(c);
    const image = await body(c, CardImage);
    if (d.llm) limits.ai(c);
    const read = await readCard(d, image, deadline(c, d.cfg.LLM_TIMEOUT_MS + 2000));
    log("info", "cover_card_read", { scheme: read.scheme, found: read.last4 !== null });
    return c.json(read);
  });

  // Saved only after her yes, said or tapped (R2.4), by her or her family (R2.5).
  r.put("/me/patients/:pid/cover/card", async (c) => {
    const { accountId, patientId } = access(c);
    const input = await body(c, CardInput);
    const card = cover.saveCard(patientId, input, accountId);
    d.repos.audit.add(
      null,
      "cover_card_saved",
      { patientId, scheme: card.scheme, method: card.method, demo: card.demo },
      `account:${accountId}`,
    );
    return c.json({ card });
  });

  r.post("/me/patients/:pid/cover/card/remove", (c) => {
    const { accountId, patientId } = access(c);
    if (cover.removeCard(patientId))
      d.repos.audit.add(null, "cover_card_removed", { patientId }, `account:${accountId}`);
    return c.json({ ok: true });
  });

  return r;
}
