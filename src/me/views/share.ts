import { ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { t as translate, type Vars } from "../../../shared/i18n/t.ts";
import { qrEncode, qrSvg } from "../../../shared/record/qr.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import {
  collapseViews,
  dateTimeText,
  formatCode,
  recordLink,
  recordPage,
  spokenCode,
  timeText,
} from "../../../shared/record/share-ui.ts";
import type { Share, ShareCreated, ShareView } from "../../../shared/schemas/record.ts";
import type { ViewCtx, YesNoResult } from "../ctx.ts";
import { errorText, isCancel } from "../errors.ts";
import { createAskYesNo } from "../yesno.ts";

/** How often the view checks for a doctor's claim while it is open (the claim reaches her within 3 s). */
const POLL_MS = 3000;

/** Claims already put to her on this page load: each is asked once, then waits as a card with "Answer". */
const asked = new Set<string>();

type Tr = (key: string, vars?: Vars) => string;

/**
 * `#/share` (CH-10.R1): she, or family on her profile, shows a QR and a 6-digit code; a doctor claims it; the
 * question "Dr X at Y wants to see your record. Allow for 24 hours?" is put to her in her language, by voice
 * and by tap (C4, C10), and her answer is recorded with who held the phone. Active shares can be stopped at
 * any time, and each shows what the doctor opened. Strings: `p4share.*` (shared/i18n/ui/p4share.ts).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const s: Tr = (key, vars) => ctx.t(`p4share.${key}`, vars);
  const base = `/me/patients/${encodeURIComponent(ctx.patient.patientId)}/shares`;
  const herLang = ctx.patient.language;
  const tHer: Tr = (key, vars) => translate(key, herLang, vars);
  let herAsk: ReturnType<typeof createAskYesNo> | null = null;

  const list = async () => (await ctx.api<{ shares: Share[] }>("GET", base)).shares;
  let shares = await list();
  /** The code on screen. The server keeps only hashes, so it is shown once and kept in memory only. */
  let current: ShareCreated | null = null;
  let asking = false;
  let busy = false;
  let drawn = "";
  const openLogs = new Set<string>();

  const root = h("div", { class: "stack" });
  replace(
    ctx.el,
    h("h1", {}, icon("share"), " ", ctx.t("me.tile.share")),
    h("p", { class: "muted" }, s("intro")),
    root,
    h("p", { class: "small muted" }, icon("shield"), " ", s("hiddenNote")),
  );

  // ---- words ---------------------------------------------------------------------------------

  const who = (sh: Share) => sh.claimer?.name ?? s("unclaimed");
  const where = (sh: Share) => {
    const c = sh.claimer;
    if (!c) return "";
    const parts = [c.specialty, c.hospital].filter(Boolean);
    return [...parts, c.signedIn ? null : s("notChecked")].filter(Boolean).join(" · ");
  };
  /** The question, in the language of `tr`: what the doctor wants, a word on guests, and "Allow for 24 hours?". */
  const question = (sh: Share, tr: Tr) => {
    const c = sh.claimer!;
    const vars = {
      doctor: c.name,
      hospital: c.hospital ?? "",
      name: ctx.patient.firstName || ctx.patient.name,
    };
    const self = ctx.patient.role === "self";
    return [
      tr(`p4share.${self ? "ask.wants" : "ask.wantsFamily"}`, vars),
      c.signedIn ? "" : tr("p4share.ask.guest"),
      tr("p4share.ask.allow24"),
    ]
      .filter(Boolean)
      .join(" ");
  };
  const tShown: Tr = (key, vars) => ctx.t(key, vars);

  // ---- actions -------------------------------------------------------------------------------

  const refresh = async () => {
    shares = await list();
    if (current && shares.find((x) => x.id === current!.share.id)?.status !== "open") current = null;
    draw();
  };

  const failed = (err: unknown) => {
    if (isCancel(err)) return;
    if (err instanceof ApiErr && (err.code === "share_not_pending" || err.code === "share_closed"))
      toast(s("changed"), { tone: "warn" });
    else toast(errorText(err, ctx.t), { tone: "danger" });
  };

  const decide = async (sh: Share, res: Pick<YesNoResult, "method" | "heard">, allow: boolean) => {
    busy = true;
    try {
      await ctx.api("POST", `${base}/${encodeURIComponent(sh.id)}/decide`, {
        allow,
        method: res.method,
        transcript: res.heard ? res.heard.slice(0, 500) : null,
        language: herLang,
      });
      toast(allow ? s("allowed", { doctor: who(sh) }) : s("denied"));
    } catch (err) {
      failed(err);
    } finally {
      busy = false;
      await refresh().catch(failed);
    }
  };

  /** Puts the question to her, in her language: the app's own helper when that is also the app's language. */
  const askHer = async (sh: Share) => {
    if (asking) return;
    asking = true;
    try {
      const res =
        herLang === ctx.lang
          ? await ctx.askYesNo(question(sh, tShown), { title: s("ask.title") })
          : await (herAsk ??= createAskYesNo(ctx.cfg))(question(sh, tHer), herLang, tHer, {
              title: tHer("p4share.ask.title"),
            });
      if (res.answer) await decide(sh, res, res.answer === "yes");
    } catch (err) {
      failed(err);
    } finally {
      asking = false;
    }
  };

  const create = async (btn: HTMLButtonElement) => {
    btn.disabled = true;
    replace(btn, icon("loader"), s("showing"));
    busy = true;
    try {
      current = await ctx.api<ShareCreated>("POST", base, {});
      shares = await list();
    } catch (err) {
      failed(err);
    } finally {
      busy = false;
      draw(true);
    }
  };

  /** Stops a share. With a doctor on it, she says or taps yes first; an unused code just ends. */
  const stop = async (sh: Share) => {
    if (sh.claimer) {
      const yes = await ctx.askYesNo(s("stopAsk", { doctor: who(sh) }), { title: s("stop") });
      if (yes.answer !== "yes") return;
    }
    busy = true;
    try {
      await ctx.api("POST", `${base}/${encodeURIComponent(sh.id)}/revoke`, {});
      toast(sh.status === "open" ? s("code.cancelled") : s("stopped"));
      if (current?.share.id === sh.id) current = null;
    } catch (err) {
      failed(err);
    } finally {
      busy = false;
      await refresh().catch(failed);
    }
  };

  // ---- pieces --------------------------------------------------------------------------------

  const button = (cls: string, ic: Parameters<typeof icon>[0], label: string, run: () => unknown) =>
    h("button", { class: `btn ${cls}`, type: "button", onclick: () => void run() }, icon(ic), label);

  const pendingCard = (sh: Share) =>
    h(
      "section",
      { class: "card stack", "data-id": sh.id },
      h("h2", {}, icon("shield"), " ", s("ask.title")),
      h("p", { class: "me-what" }, question(sh, tShown)),
      sh.answerBy
        ? h("p", { class: "small muted" }, s("ask.by", { time: timeText(sh.answerBy, ctx.lang) }))
        : null,
      h(
        "div",
        { class: "me-yesno" },
        button("primary xl", "check", s("ask.yes"), () => decide(sh, { method: "tap", heard: null }, true)),
        button("xl", "x", s("ask.no"), () => decide(sh, { method: "tap", heard: null }, false)),
      ),
      button("lg", "mic", s("ask.answer"), () => askHer(sh)),
    );

  const codeCard = (cur: ShareCreated) => {
    const svg = qrSvg(qrEncode(recordLink(ctx.cfg.publicUrl, cur.token, location.origin)));
    return h(
      "section",
      { class: "card stack" },
      h("h2", {}, icon("qr"), " ", s("code.title")),
      h("img", {
        src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
        alt: s("code.qrAlt"),
        width: 240,
        height: 240,
      }),
      h("p", { class: "me-code num", "aria-label": spokenCode(cur.code) }, formatCode(cur.code)),
      h("p", {}, icon("clock"), " ", s("code.until", { time: timeText(cur.share.claimUntil, ctx.lang) })),
      h(
        "p",
        { class: "small muted" },
        s("code.how", { url: recordPage(ctx.cfg.publicUrl, location.origin) }),
      ),
      h("p", { class: "muted", role: "status" }, icon("loader"), " ", s("code.waiting")),
      h(
        "div",
        { class: "row" },
        button("lg", "volume", s("code.say"), () =>
          ctx.speak(s("code.spoken", { code: spokenCode(cur.code) })),
        ),
        button("lg danger", "x", s("code.cancel"), () => stop(cur.share)),
      ),
    );
  };

  const logLines = (views: ShareView[]) =>
    views.length
      ? collapseViews(views).map((l) =>
          h(
            "li",
            {},
            h("span", { class: "num" }, dateTimeText(l.at, ctx.lang)),
            " · ",
            s(`what.${l.what}`),
            l.date ? ` · ${labelDate(l.date, ctx.lang)}` : "",
            l.count > 1 ? h("span", { class: "muted" }, ` ×${l.count}`) : null,
          ),
        )
      : [h("li", { class: "muted" }, s("noViews"))];

  /** "What the doctor opened": loaded when opened, and again while open when the count grows. */
  const logOf = (sh: Share) => {
    const body = h("ul", { class: "me-lines" });
    const load = () =>
      ctx
        .api<{ views: ShareView[] }>("GET", `${base}/${encodeURIComponent(sh.id)}/views`)
        .then((r) => replace(body, logLines(r.views)))
        .catch(failed);
    const details = h(
      "details",
      { "data-log": sh.id },
      h("summary", {}, s("views", { count: sh.views })),
      body,
    );
    details.open = openLogs.has(sh.id);
    if (details.open) void load();
    details.addEventListener("toggle", () => {
      if (details.open) {
        openLogs.add(sh.id);
        void load();
      } else openLogs.delete(sh.id);
    });
    return details;
  };

  const shareLine = (sh: Share) =>
    h(
      "li",
      { class: "stack", "data-id": sh.id },
      h(
        "div",
        { class: "row between" },
        h(
          "span",
          {},
          h("strong", {}, sh.status === "open" ? s("status.open") : who(sh)),
          where(sh) ? h("span", { class: "small muted" }, ` · ${where(sh)}`) : null,
        ),
        h("span", { class: `badge ${sh.status === "approved" ? "live" : ""}` }, s(`status.${sh.status}`)),
      ),
      sh.status === "approved" && sh.expiresAt
        ? h(
            "p",
            { class: "small" },
            icon("clock"),
            " ",
            s("until", { time: dateTimeText(sh.expiresAt, ctx.lang) }),
          )
        : sh.status === "open"
          ? h("p", { class: "small" }, s("code.until", { time: timeText(sh.claimUntil, ctx.lang) }))
          : h("p", { class: "small muted" }, dateTimeText(sh.decidedAt ?? sh.createdAt, ctx.lang)),
      sh.claimer ? logOf(sh) : null,
      sh.status === "approved" || sh.status === "open"
        ? sh.status === "open"
          ? button("danger", "x", s("code.cancel"), () => stop(sh))
          : button("danger", "ban", s("stop"), () => stop(sh))
        : null,
    );

  /** Draws the view again, only when something she can see has changed (or `force`). */
  function draw(force = false): void {
    const showing = current && shares.some((x) => x.id === current!.share.id && x.status === "open");
    const key = JSON.stringify([
      showing ? current!.share.id : null,
      shares.map((x) => [x.id, x.status, x.views, x.expiresAt]),
    ]);
    if (!force && key === drawn) return;
    drawn = key;
    const claimed = shares.filter((x) => x.status === "claimed");
    const live = shares.filter(
      (x) => x.status === "approved" || (x.status === "open" && x.id !== current?.share.id),
    );
    const past = shares.filter((x) => ["declined", "revoked", "expired"].includes(x.status));
    replace(
      root,
      claimed.map(pendingCard),
      showing
        ? codeCard(current!)
        : h(
            "button",
            {
              class: "btn primary xl",
              type: "button",
              onclick: (e: Event) => void create(e.currentTarget as HTMLButtonElement),
            },
            icon("qr"),
            s("show"),
          ),
      live.length
        ? h(
            "section",
            { class: "card stack" },
            h("h2", {}, s("active")),
            h("ul", { class: "me-lines" }, live.map(shareLine)),
          )
        : null,
      past.length
        ? h(
            "details",
            { class: "card" },
            h("summary", {}, s("past")),
            h("ul", { class: "me-lines" }, past.map(shareLine)),
          )
        : null,
      shares.length ? null : h("p", { class: "muted" }, s("none")),
    );
  }

  // ---- the claim reaches her -----------------------------------------------------------------

  const askNext = () => {
    const next = shares.find((x) => x.status === "claimed" && !asked.has(x.id));
    if (!next || asking) return;
    asked.add(next.id);
    void askHer(next);
  };

  /** Polls while the view is on screen; stops by itself when she goes elsewhere. */
  const tick = async () => {
    if (!root.isConnected) return;
    if (!busy && !asking) {
      try {
        await refresh();
        askNext();
      } catch {
        // Offline for a moment: the next check tries again.
      }
    }
    if (root.isConnected) setTimeout(() => void tick(), POLL_MS);
  };

  draw(true);
  askNext();
  setTimeout(() => void tick(), POLL_MS);
}
