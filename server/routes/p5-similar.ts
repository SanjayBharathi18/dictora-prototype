import { Hono } from "hono";
import { ApiError, body, createRateLimiter, type Deps } from "../http.ts";
import { clientIp, type Limits } from "../guard.ts";
import { requireAccess } from "../auth/guard.ts";
import { createAccounts } from "../platform/accounts.ts";
import { createSimilar } from "../similar/similar.ts";
import { P5NoticeInput, SimilarQuery } from "../../shared/schemas/similar.ts";

/**
 * CH-15 (P5 · patients like this one): this feature's API. Owned by CH-15.
 *
 * `server/app.ts` mounts this router once, under `/api`, after the core routes. Every
 * `/me/patients/:pid/*` route calls `requireAccess(c, d, pid)` from `server/auth/guard.ts` first.
 *
 *   GET  /me/patients/:pid/similar?procedure=&hospitalId=&lang=   → SimilarResult (30 a minute per client)
 *   POST /me/patients/:pid/similar/notice  { answer, method, heard, language } → { ok, answer }
 *
 * The doctor's panel gets the same reply through `similarPanel` (server/similar/panel.ts), served by CH-10.
 */
export function p5SimilarRoutes(d: Deps, _limits: Limits): Hono {
  const r = new Hono();
  const similar = createSimilar(d);
  const accounts = createAccounts(d.db);
  const perClient = createRateLimiter(30, 60_000);

  r.get("/me/patients/:pid/similar", (c) => {
    const pid = c.req.param("pid");
    const { accountId } = requireAccess(c, d, pid);
    if (!perClient(clientIp(c, d.cfg.trustProxy)))
      throw new ApiError(
        429,
        "rate_limited",
        "Too many requests for similar patients.",
        "Wait a minute and try again.",
        {},
        { "Retry-After": "60" },
      );
    const q = SimilarQuery.safeParse(c.req.query());
    if (!q.success)
      throw new ApiError(
        400,
        "invalid_query",
        "That procedure, hospital or language is not known.",
        "Go back and open Similar patients again.",
      );
    const account = accounts.get(accountId);
    const lang =
      q.data.lang ??
      (account ? accounts.out(account).uiLanguage : null) ??
      accounts.profile(accountId, pid)?.language ??
      "en-IN";
    return c.json(
      similar.result({
        patientId: pid,
        audience: "patient",
        lang,
        hospitalId: q.data.hospitalId ?? null,
        procedure: q.data.procedure ?? null,
        actor: `account:${accountId}`,
      }),
    );
  });

  // Her answer to the one-time notice (C4): said or tapped, by her or recorded by family for her.
  r.post("/me/patients/:pid/similar/notice", async (c) => {
    const pid = c.req.param("pid");
    const { accountId, role } = requireAccess(c, d, pid);
    const input = await body(c, P5NoticeInput);
    similar.saveNotice(pid, input, accountId, role);
    return c.json({ ok: true, answer: input.answer });
  });

  return r;
}
