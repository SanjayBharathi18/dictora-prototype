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

/**
 * The code on her screen, per account and profile, for as long as the page is open: back on Share within its 15
 * minutes she sees the same code. Memory only: the server keeps hashes, so a code is never stored anywhere.
 */
const kept = new Map<string, ShareCreated>();

type Tr = (key: string, vars?: Vars) => string;

/**
 * `#/share`: her code as a ticket, a QR over a 6-digit code with its
 * time limit, to show a doctor; who can see the record now, each with Stop sharing behind a confirm sheet;
 * earlier shares folded away. A doctor's claim is put to her in her language, by voice and by tap, and
 * her answer is recorded with who held the phone. Strings: `p4share.*` (shared/i18n/ui/p4share.ts).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const s: Tr = (key, vars) => ctx.t(`p4share.${key}`, vars);
  const base = `/me/patients/${encodeURIComponent(ctx.patient.patientId)}/shares`;
  const herLang = ctx.patient.language;
  const tHer: Tr = (key, vars) => translate(key, herLang, vars);
  const self = ctx.patient.role === "self";
  let herAsk: ReturnType<typeof createAskYesNo> | null = null;

  const pid = `${ctx.session.account.id}:${ctx.patient.patientId}`;
  const list = async () => (await ctx.api<{ shares: Share[] }>("GET", base)).shares;
  let shares = await list();
  /** The code on screen (see `kept`). */
  let current: ShareCreated | null = kept.get(pid) ?? null;
  const isOpen = (c: ShareCreated | null) =>
    c !== null && shares.some((x) => x.id === c.share.id && x.status === "open");
  const keep = (c: ShareCreated | null) => {
    current = c;
    if (c) kept.set(pid, c);
    else kept.delete(pid);
  };
  if (!isOpen(current)) keep(null);
  let asking = false;
  let busy = false;
  let drawn = "";
  const openLogs = new Set<string>();

  const root = h("div", { class: "me-share" });

  // ---- words ---------------------------------------------------------------------------------

  const who = (sh: Share) => sh.claimer?.name ?? s("unclaimed");
  const where = (sh: Share) => {
    const c = sh.claimer;
    if (!c) return "";
    return [c.specialty, c.hospital, c.signedIn ? null : s("notChecked")].filter(Boolean).join(", ");
  };
  /** The question, in the language of `tr`: what the doctor wants, a word on guests, and "Allow for 24 hours?". */
  const question = (sh: Share, tr: Tr) => {
    const c = sh.claimer!;
    const vars = {
      doctor: c.name,
      hospital: c.hospital ?? "",
      name: ctx.patient.firstName || ctx.patient.name,
    };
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
    if (!isOpen(current)) keep(null);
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
    btn.querySelector(".icon")?.classList.add("spin");
    busy = true;
    try {
      keep(await ctx.api<ShareCreated>("POST", base, {}));
      shares = await list();
    } catch (err) {
      failed(err);
    } finally {
      busy = false;
      draw(true);
    }
  };

  /** Stops a share. With a doctor on it, a confirm sheet asks first; an unused code just ends. */
  const stop = async (sh: Share) => {
    if (sh.claimer) {
      const yes = await ctx.askYesNo(s("stopQ", { doctor: who(sh) }), {
        yes: s("stopYes"),
        danger: true,
        voice: false,
      });
      if (yes.answer !== "yes") return;
    }
    busy = true;
    try {
      await ctx.api("POST", `${base}/${encodeURIComponent(sh.id)}/revoke`, {});
      toast(sh.status === "open" ? s("code.cancelled") : s("stopped"));
      if (current?.share.id === sh.id) keep(null);
    } catch (err) {
      failed(err);
    } finally {
      busy = false;
      await refresh().catch(failed);
    }
  };

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast(s("code.copied"));
    } catch (err) {
      failed(err);
    }
  };

  // ---- pieces --------------------------------------------------------------------------------

  const button = (cls: string, ic: Parameters<typeof icon>[0], label: string, run: () => unknown) =>
    h("button", { class: `btn ${cls}`, type: "button", onclick: () => void run() }, icon(ic), label);

  /** A doctor asked to see the record: the question first, with yes and no, and "Answer" by voice again. */
  const pendingCard = (sh: Share) =>
    h(
      "section",
      { class: "share-row ask", "data-id": sh.id, "aria-labelledby": `ask-${sh.id}` },
      h("span", { class: "badge warn" }, icon("shield"), s("status.claimed")),
      h("h2", { id: `ask-${sh.id}`, class: "me-ask-title" }, s("ask.title")),
      h("p", { class: "me-q" }, question(sh, tShown)),
      sh.answerBy
        ? h("p", { class: "me-hint" }, s("ask.by", { time: timeText(sh.answerBy, ctx.lang) }))
        : null,
      h(
        "div",
        { class: "me-yesno-row" },
        button("primary lg", "check", s("ask.yes"), () => decide(sh, { method: "tap", heard: null }, true)),
        button("outline lg", "x", s("ask.no"), () => decide(sh, { method: "tap", heard: null }, false)),
        button("ghost", "mic", s("ask.answer"), () => askHer(sh)),
      ),
    );

  /** The code digits, grouped 3 + 3, each arriving in turn. A screen reader hears the code read digit by digit. */
  const codeDigits = (code: string) => {
    let k = 0;
    return h(
      "p",
      { class: "code-big", "aria-label": spokenCode(code) },
      formatCode(code)
        .split(" ")
        .map((group) =>
          h(
            "span",
            { "aria-hidden": "true" },
            [...group].map((d) => h("b", { style: `--k:${k++}` }, d)),
          ),
        ),
    );
  };

  /** The ticket's notches sit level with its perforation, wherever the words put it. */
  const notched = (el: HTMLElement) => {
    const perf = el.querySelector<HTMLElement>(".perf");
    if (!perf || typeof ResizeObserver === "undefined") return el;
    new ResizeObserver(() => {
      if (el.offsetHeight) el.style.setProperty("--cut", `${perf.offsetTop}px`);
    }).observe(el);
    return el;
  };

  /** The ticket: the QR and the code to show, until when it works, and what to do with it. */
  const ticket = (cur: ShareCreated) => {
    const svg = qrSvg(qrEncode(recordLink(ctx.cfg.publicUrl, cur.token, location.origin)));
    return h(
      "div",
      { class: "ticket-wrap" },
      notched(
        h(
          "section",
          { class: "ticket", "aria-labelledby": "me-ticket-h" },
          h(
            "div",
            { class: "top" },
            h("h2", { id: "me-ticket-h" }, s("code.title")),
            h(
              "div",
              { class: "qr" },
              h("img", {
                src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
                alt: s("code.qrAlt"),
                width: 176,
                height: 176,
              }),
              h("span", { class: "finder", "aria-hidden": "true" }),
            ),
          ),
          h("div", { class: "perf", "aria-hidden": "true" }),
          h(
            "div",
            { class: "bot" },
            codeDigits(cur.code),
            h(
              "p",
              { class: "valid" },
              icon("clock"),
              s("code.until", { time: timeText(cur.share.claimUntil, ctx.lang) }),
            ),
            // One action, Copy code, with the speaker beside it to read the code out to the doctor.
            h(
              "div",
              { class: "ticket-actions" },
              button("sm", "copy", s("code.copy"), () => copy(cur.code)),
              h(
                "button",
                {
                  class: "icon-btn",
                  type: "button",
                  "aria-label": s("code.say"),
                  title: s("code.say"),
                  onclick: () => void ctx.speak(s("code.spoken", { code: spokenCode(cur.code) })),
                },
                icon("volume"),
              ),
            ),
            h(
              "p",
              { class: "ticket-note me-waiting", role: "status" },
              icon("loader"),
              " ",
              s("code.waiting"),
            ),
            button("sm ghost me-cancel", "x", s("code.cancel"), () => stop(cur.share)),
          ),
        ),
      ),
    );
  };

  /** No code yet: the same ticket, waiting for one tap. */
  const emptyTicket = () =>
    h(
      "div",
      { class: "ticket-wrap" },
      notched(
        h(
          "section",
          { class: "ticket blank", "aria-labelledby": "me-ticket-h" },
          h(
            "div",
            { class: "top" },
            h("div", { class: "qr ghost", "aria-hidden": "true" }, icon("qr")),
            h("h2", { id: "me-ticket-h" }, s("start.title")),
            h("p", { class: "ticket-note" }, s("start.note")),
          ),
          h("div", { class: "perf", "aria-hidden": "true" }),
          h(
            "div",
            { class: "bot" },
            h(
              "button",
              {
                class: "btn primary lg block",
                type: "button",
                onclick: (e: Event) => void create(e.currentTarget as HTMLButtonElement),
              },
              icon("qr"),
              s("show"),
            ),
          ),
        ),
      ),
    );

  const logLines = (views: ShareView[]) =>
    views.length
      ? collapseViews(views).map((l) =>
          h(
            "li",
            {},
            h("span", { class: "num" }, dateTimeText(l.at, ctx.lang)),
            ": ",
            s(`what.${l.what}`),
            l.date ? `, ${labelDate(l.date, ctx.lang)}` : "",
            l.count > 1 ? ` (${l.count})` : "",
          ),
        )
      : [h("li", {}, s("noViews"))];

  /** "What the doctor opened": loaded when opened, and again while open when the count grows. */
  const logOf = (sh: Share) => {
    const body = h("ul", {});
    const load = () =>
      ctx
        .api<{ views: ShareView[] }>("GET", `${base}/${encodeURIComponent(sh.id)}/views`)
        .then((r) => replace(body, logLines(r.views)))
        .catch(failed);
    const details = h(
      "details",
      { class: "me-views", "data-log": sh.id },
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

  /** One doctor who can see the record now (or a code still open from before): who, until when, Stop sharing. */
  const shareRow = (sh: Share) =>
    h(
      "article",
      { class: "share-row", "data-id": sh.id },
      sh.status === "approved" ? h("span", { class: "badge ok" }, icon("check"), s("status.approved")) : null,
      h("b", {}, sh.status === "open" ? s("status.open") : who(sh)),
      where(sh) ? h("span", {}, where(sh)) : null,
      sh.status === "approved" && sh.expiresAt
        ? h("span", { class: "valid" }, s("until", { time: dateTimeText(sh.expiresAt, ctx.lang) }))
        : h("span", { class: "valid" }, s("code.until", { time: timeText(sh.claimUntil, ctx.lang) })),
      sh.claimer ? logOf(sh) : null,
      h(
        "div",
        { class: "risky" },
        sh.status === "open"
          ? button("danger", "x", s("code.cancel"), () => stop(sh))
          : button("danger", "x", s("stop"), () => stop(sh)),
      ),
    );

  /** An earlier share: who, how it ended, when, and what the doctor opened. */
  const pastRow = (sh: Share) =>
    h(
      "li",
      { class: "me-past", "data-id": sh.id },
      h("b", {}, who(sh)),
      h("span", {}, `${s(`status.${sh.status}`)}, ${dateTimeText(sh.decidedAt ?? sh.createdAt, ctx.lang)}`),
      sh.claimer ? logOf(sh) : null,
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
      showing ? ticket(current!) : emptyTicket(),
      h("div", { class: "sec-h" }, h("h2", {}, s("who"))),
      live.length
        ? live.map(shareRow)
        : h(
            "p",
            { class: "share-row only" },
            icon("lock"),
            h("span", {}, self ? s("onlyYou") : s("noDoctor")),
          ),
      h("p", { class: "me-note me-hidden-note" }, icon("eyeOff"), h("span", {}, s("hiddenNote"))),
      past.length
        ? h(
            "details",
            { class: "me-fold" },
            h("summary", {}, icon("history"), h("span", {}, s("past")), icon("expand")),
            h("ul", { class: "me-fold-body me-past-list" }, past.map(pastRow)),
          )
        : null,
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

  // The screen opens on her code: a new one when none is on screen (it ends her unused ones).
  // If that fails, the blank ticket offers Show my code to try again.
  if (!current) {
    try {
      keep(await ctx.api<ShareCreated>("POST", base, {}));
      shares = await list();
    } catch (err) {
      failed(err);
    }
  }
  replace(
    ctx.el,
    // The screen's name sits in the top bar; the ticket is the first thing in view.
    h("h1", { class: "visually-hidden" }, ctx.t("me.tile.share")),
    root,
  );
  draw(true);
  askNext();
  setTimeout(() => void tick(), POLL_MS);
}
