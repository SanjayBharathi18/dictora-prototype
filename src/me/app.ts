import { api, ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { getPref, setPref } from "../lib/prefs.ts";
import { toast } from "../lib/toast.ts";
import { withTransition } from "../lib/ui.ts";
import { configureVoice, speak, stopSpeaking } from "../voice/speak.ts";
import { t as translate, type Vars } from "../../shared/i18n/t.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import type { Me, Profile } from "../../shared/schemas/platform.ts";
import { langPicker, renderHeader } from "./header.ts";
import { renderGuide } from "./guide.ts";
import { TAB_VIEWS, tabBar } from "./tabbar.ts";
import { createAskYesNo } from "./yesno.ts";
import { HOME, parentHref, parseRoute, routeHref, type Route } from "./router.ts";
import { errorText, isCancel } from "./errors.ts";
import type { MeSession, Params, StartCtx, View, ViewCtx } from "./ctx.ts";

export type MeAppParts = {
  header: HTMLElement;
  /** The phone screen's one scrolling part: the open screen draws in here. */
  main: HTMLElement;
  /** The bottom of the phone screen, where the tab bar sits on the top-level screens. */
  dock: HTMLElement;
  /** The phone's status bar clock (shown on a laptop, where the app sits in a phone). */
  clock: HTMLElement;
  /** Beside the phone on a laptop: what the open screen is for and what to try (guide.ts). */
  guide: HTMLElement | null;
  /** `#/<view>` → its module's `render`. A name not here opens home. */
  views: Record<string, View>;
  signin: (ctx: StartCtx) => Promise<void>;
  profiles: (ctx: StartCtx) => Promise<void>;
};

type T = (key: string, vars?: Vars) => string;

/** A new screen may take this long to draw before it comes in with a loading shape instead. */
const DRAW_WAIT_MS = 500;
/** Screens that show nothing clinical, so no banner: sharing, family and settings. Home draws its own. */
const NO_BANNER = new Set(["home", "share", "family", "settings"]);
/** The screen that ends with the badges and the demo note: home. */
const FOOT = new Set(["home"]);
/** The tab bar shrinks once she has scrolled this far down, and grows back as she scrolls up. */
const SHRINK_AT_PX = 60;
/** A tap on one of home's rows this recently grows that row into the next screen's title. */
const GROW_MS = 1200;

const isLang = (v: string): v is LangCode => LANGUAGES.some((l) => l.code === v);

/** Where this phone keeps the profile an account opened last (it opens again at the next visit). */
export const profileKeyOf = (accountId: string) => `me.profile.${accountId}`;

/** Large text (120 %), chosen in Settings, kept on this phone. */
export function largeTextOn(): boolean {
  return getPref("me.largeText", "off") === "on";
}

export function setLargeText(on: boolean): void {
  const root = document.documentElement;
  root.classList.add("switching"); // the size changes at once, without every transition firing
  root.classList.toggle("large-text", on);
  setPref("me.largeText", on ? "on" : "off");
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("switching")));
}

/**
 * Details hidden (a preference on this phone): medicine names, how to take them and diagnoses
 * are blurred.
 */
function privateOn(): boolean {
  return getPref("me.private", "off") === "on";
}

function setPrivate(main: HTMLElement, on: boolean): void {
  setPref("me.private", on ? "on" : "off");
  main.classList.toggle("private", on);
}

/** The banner (docs/safety.md): a quiet line with the shield. */
export function banner(t: T): HTMLElement {
  return h("p", { class: "me-banner" }, icon("shield", { fill: true }), h("span", {}, t("me.banner")));
}

/** A date as a calendar tile: the short month over the day. Screen readers skip it. */
export function whenTile(date: string, lang: LangCode): HTMLElement {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  const month = (() => {
    try {
      return new Intl.DateTimeFormat(lang, { month: "short", timeZone: "UTC" }).format(d);
    } catch {
      return "";
    }
  })();
  return h("span", { class: "when", "aria-hidden": "true" }, h("small", {}, month), String(d.getUTCDate()));
}

/** Before sign-in: the language picked on this phone, else the browser's, else English. */
function deviceLang(): LangCode {
  const stored = getPref("me.lang", "");
  if (isLang(stored)) return stored;
  for (const l of navigator.languages ?? []) {
    const hit = LANGUAGES.find((x) => x.code.slice(0, 2) === l.slice(0, 2).toLowerCase());
    if (hit) return hit.code;
  }
  return "en-IN";
}

/** The shape of a screen while it loads (it shows only when loading takes a while). */
const skeleton = (t: T) =>
  h(
    "div",
    { class: "me-skel", role: "status", "aria-label": t("me.loading") },
    h("span", { class: "skel me-skel-title" }),
    h("span", { class: "skel me-skel-line" }),
    h("span", { class: "skel me-skel-card" }),
    h("span", { class: "skel me-skel-card" }),
  );

/** The honest badges: demo data, the AI mode and the speech path, in her language. */
function badges(cfg: AppConfig, t: T): HTMLElement {
  const b = h("div", { class: "badges" });
  if (cfg.demo) b.append(h("span", { class: "badge" }, t("me.badge.demo")));
  b.append(
    cfg.llmMode === "live"
      ? h("span", { class: "badge live" }, t("me.badge.live"))
      : h("span", { class: "badge rules" }, t("me.badge.rules")),
    cfg.sttProvider === "cloud"
      ? h("span", { class: "badge live" }, t("me.badge.cloudSpeech"))
      : h("span", { class: "badge rules" }, t("me.badge.browserMic")),
  );
  return b;
}

/** The top bar's title: what the screen names itself there (`data-bar-title`), else its big heading. */
const barTitle = (el: HTMLElement) =>
  el.querySelector<HTMLElement>("[data-bar-title]")?.dataset["barTitle"] ??
  el.querySelector("h1")?.textContent ??
  "";

/**
 * A view's own tools for the top bar (an element marked `data-bar-tool`, such as home's "Hear today's medicines"):
 * moved into the bar before the bar's own tools, in place of the ones a previous draw put there.
 */
function pullTools(el: HTMLElement, header: HTMLElement): void {
  const found = [...el.querySelectorAll<HTMLElement>("[data-bar-tool]")];
  const sp = header.querySelector(".me-top-sp");
  if (!found.length || !sp) return;
  for (const old of header.querySelectorAll("[data-bar-tool]")) old.remove();
  sp.after(...found);
}

/**
 * Where the banner goes: right after the block that holds the screen's big heading. A view that wraps its heading in
 * its own `header` inside a root div (Ask, Nearby, Insurance) gets the banner under that header, not after
 * the whole view (under the heading, not at the foot; docs/safety.md).
 */
function headingBlock(el: HTMLElement): HTMLElement | null {
  const h1 = el.querySelector("h1");
  if (!h1) return null;
  const head = h1.closest("header");
  if (head && head !== el && el.contains(head)) return head;
  let top: HTMLElement | null = h1;
  while (top && top.parentElement !== el) top = top.parentElement;
  return top;
}

/**
 * The patient app: who is signed in, which profile is open, which language, and which view
 * the hash names. Views draw themselves into `ctx.el`; this draws the frame around them (the top bar with
 * Back and the title, the banner under the screen's heading, home's footer with the badges, and the tab bar with
 * the mic on the top-level screens) and moves between screens: forward slides in from the
 * right, Back slides back, one tab to another fades, and a row tapped on home grows into the next screen's title.
 */
export function startMeApp(parts: MeAppParts): void {
  let cfg: AppConfig | null = null;
  let session: MeSession | null = null;
  let turn = 0;
  /** A screen is on: the next one comes in with a transition. */
  let shown = false;
  let ask: ReturnType<typeof createAskYesNo> | null = null;
  /** This tab's screens, oldest first, and how far each was scrolled: Back returns there. */
  const trail: { hash: string; y: number }[] = [];
  /**
   * The next screen draws here, out of sight, until it is ready to come in. It is in the page, so a view that
   * checks `ctx.el.isConnected` after a fetch still draws; a screen she has moved on from is taken out.
   */
  const stage = h("div", { class: "me-stage", hidden: true });
  document.body.append(stage);
  /** The row on home she tapped last, to grow into the next title. */
  let tapped: { el: HTMLElement; at: number } | null = null;
  /** Follows the open screen's heading into the top bar's title. */
  let follow: MutationObserver | null = null;
  /** The view on screen now, so a move from one tab to another fades instead of sliding. */
  let onScreen = "";

  const profileKey = () => profileKeyOf(session?.account.id ?? "");
  const openProfile = (): Profile | null => {
    if (!session) return null;
    const id = getPref(profileKey(), "");
    return (
      session.profiles.find((p) => p.patientId === id) ??
      (session.profiles.length === 1 ? session.profiles[0]! : null)
    );
  };
  /** The account's own language, else the open profile's, else this phone's. */
  const langOf = (patient: Profile | null): LangCode =>
    session?.account.uiLanguage ?? patient?.language ?? deviceLang();
  const tFor =
    (lang: LangCode): T =>
    (key, vars) =>
      translate(key, lang, vars);

  const loadSession = async (): Promise<MeSession | null> => {
    try {
      const me = await api<Me>("GET", "/me");
      return { account: me.account, profiles: me.profiles };
    } catch (err) {
      if (err instanceof ApiErr && err.status === 401) return null;
      throw err;
    }
  };

  const go = (view: string, params: Params = {}) => {
    const href = routeHref(view, params);
    if (location.hash === href) void route();
    else location.hash = href;
  };

  /** Swaps the current screen for another without a new history entry (a redirect). */
  const redirect = (href: string) => {
    trail.pop();
    history.replaceState(null, "", href);
    return route();
  };

  const refresh = async () => {
    session = await loadSession();
    await route();
  };

  const setLang = async (lang: LangCode) => {
    setPref("me.lang", lang);
    if (session) {
      const me = await api<Me>("PATCH", "/me", { uiLanguage: lang });
      session = { account: me.account, profiles: me.profiles };
    }
    await route();
  };

  /** Where this screen sits in the trail: a new one, the one before (Back), or the same one drawn again. */
  function step(hash: string): { kind: "fwd" | "back" | "same"; y: number } {
    const top = trail.at(-1);
    if (top?.hash === hash) return { kind: "same", y: scroller.scrollTop };
    const prev = trail.at(-2);
    if (prev?.hash === hash) {
      trail.pop();
      return { kind: "back", y: prev.y };
    }
    if (top) top.y = scroller.scrollTop;
    trail.push({ hash, y: 0 });
    return { kind: "fwd", y: 0 };
  }

  /** Back: to the screen she came from in this tab, else to this screen's parent. */
  const backFrom = (r: Route) => () => {
    if (trail.length > 1) return history.back();
    const href = parentHref(r);
    history.replaceState(null, "", href);
    trail.splice(0, trail.length, { hash: href, y: 0 });
    void route("back");
  };

  /** The title fades into the top bar as the big heading scrolls away. */
  const scroller = parts.main;
  /** The screen keeps its name in the bar from the start (its heading is for screen readers only). */
  let barFixed = false;
  const titleIn = () => {
    const p = barFixed ? 1 : Math.min(1, Math.max(0, (scroller.scrollTop - 30) / 40));
    parts.header.style.setProperty("--title-in", p.toFixed(2));
  };
  /** Where the screen was scrolled to last: scrolling down past SHRINK_AT_PX shrinks the tab bar, up grows it. */
  let lastY = 0;
  scroller.addEventListener(
    "scroll",
    () => {
      titleIn();
      const y = scroller.scrollTop;
      parts.dock.classList.toggle("small", y > lastY && y > SHRINK_AT_PX);
      lastY = y;
    },
    { passive: true },
  );

  /** The status bar's clock (on a laptop, where the app sits in a phone): the time now. */
  const tickClock = () => {
    const now = new Date();
    parts.clock.textContent = `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
  };
  tickClock();
  window.setInterval(tickClock, 20_000);

  async function route(forced?: "back"): Promise<void> {
    if (!cfg) return;
    const config = cfg;
    const my = ++turn;
    stopSpeaking();
    const r = parseRoute(location.hash);
    const { view, params } = r;
    const move = forced ? { kind: forced, y: 0 } : step(location.hash || routeHref(HOME));
    const patient = openProfile();
    const lang = langOf(patient);
    const t = tFor(lang);
    document.documentElement.lang = lang.slice(0, 2);
    document.title = `${t("me.title")} | Dictora`;

    const open = Boolean(session && patient && view !== "profiles" && view !== "signin");
    // A name no view has opens home, so it is home's tab that shows.
    const shownTab = parts.views[view] ? view : HOME;
    const tabbed = open && TAB_VIEWS.has(shownTab);
    const canBack =
      Boolean(session) && !tabbed && view !== "signin" && (view !== "profiles" || patient !== null);
    const el = h("section", { class: "me-view stack", "aria-busy": "true" }, skeleton(t));
    stage.replaceChildren(el);
    // The banner (docs/safety.md) under the screen's heading on every screen of her record; home draws its own.
    if (open && !NO_BANNER.has(view)) {
      const line = banner(t);
      const place = () => {
        if (!line.isConnected && el.querySelector(".me-banner, .banner")) return; // the view draws its own
        const top = headingBlock(el);
        if (top && top.nextElementSibling !== line) top.after(line);
      };
      // The whole subtree: a view that redraws inside its own root would otherwise drop the banner unseen.
      new MutationObserver(place).observe(el, { childList: true, subtree: true });
    }
    // The badges (docs/safety.md) close home and the screens before a profile is open; the other screens
    // end with their content.
    const foot =
      !open || FOOT.has(view)
        ? h(
            "footer",
            { class: "me-foot" },
            badges(config, t),
            config.demo ? h("p", {}, t("me.demoNote")) : null,
          )
        : null;
    // The tab bar, with the mic, on the top-level screens only (Today, Record, Nearby): not on Ask (the mic's own
    // screen), the places More opens (Share, Insurance, Family, My orders, Settings) or a visit.
    const dock = tabbed ? tabBar({ view: shownTab, t, sheetHost: parts.main }) : null;
    const tabToTab = tabbed && TAB_VIEWS.has(onScreen) && onScreen !== shownTab;
    // The top bar holds the screen's own tools only: the eye on home. The app's language is in
    // Settings, and at the top right until a profile is open (sign-in and the profile choice have no Settings).
    const tools = !open
      ? [langPicker({ id: "me-lang", lang, t, onLang: (l) => void setLang(l).catch(fail(t)) })]
      : view === HOME
        ? [eye(t)]
        : [];

    // The new screen comes in once its view has drawn (or after DRAW_WAIT_MS, with the loading shape).
    let drawn = false;
    const show = () => {
      if (drawn || my !== turn) return;
      drawn = true;
      const first = !shown;
      const origin = tapped && Date.now() - tapped.at < GROW_MS && tapped.el.isConnected ? tapped.el : null;
      tapped = null;
      const grow = move.kind === "fwd" && origin !== null && el.querySelector("h1") !== null;
      const swap = () => {
        if (my !== turn) return; // a newer screen is on its way
        follow?.disconnect();
        const title = renderHeader(parts.header, {
          t,
          title: barTitle(el),
          onBack: canBack ? backFrom(r) : null,
          tools,
        });
        // Before sign-in the bar only holds the language, level with the logo.
        parts.header.classList.toggle("bare", !session);
        // Beside the phone: the note for the screen she sees (sign-in and profiles stand in for any screen then).
        const shownView = !session
          ? "signin"
          : view === "profiles" || !patient
            ? "profiles"
            : parts.views[view]
              ? view
              : HOME;
        if (parts.guide) renderGuide(parts.guide, shownView, t, config.demo);
        pullTools(el, parts.header);
        follow = new MutationObserver(() => {
          const words = barTitle(el);
          if (title.textContent !== words) title.textContent = words;
          pullTools(el, parts.header);
        });
        follow.observe(el, { childList: true, subtree: true, characterData: true });
        barFixed = el.querySelector("h1")?.classList.contains("visually-hidden") ?? false;
        // Wrapped only now: until this moment the screen stays in the stage, in the page (see `stage`).
        replace(parts.main, h("div", { class: "me-pad" }, el, foot));
        replace(parts.dock, dock);
        parts.dock.classList.remove("small");
        lastY = move.y;
        onScreen = open ? shownTab : "";
        parts.main.classList.toggle("has-dock", dock !== null);
        parts.main.classList.toggle("private", view === HOME && privateOn());
        scroller.scrollTop = move.y;
        titleIn();
        tickClock();
        if (grow) {
          // The row grows into the heading, or into the bar's title where the heading is for screen readers only.
          const into = barFixed ? title : el.querySelector<HTMLElement>("h1");
          if (into) {
            into.style.viewTransitionName = "me-grow";
            window.setTimeout(() => (into.style.viewTransitionName = ""), 900);
          }
        }
        if (first) el.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
        else if (move.kind !== "same") focusStart(el);
      };
      if (first || move.kind === "same") swap();
      else {
        if (grow && origin) origin.style.viewTransitionName = "me-grow";
        withTransition(swap, grow ? "grow" : tabToTab ? "fade" : move.kind);
      }
      shown = true;
    };
    const watch = new MutationObserver(() => {
      watch.disconnect();
      el.removeAttribute("aria-busy");
      show();
    });
    watch.observe(el, { childList: true });
    window.setTimeout(show, DRAW_WAIT_MS);

    const start: StartCtx = {
      api,
      session,
      lang,
      t,
      el,
      cfg: config,
      params,
      signedIn: (s) => {
        session = s;
        go(HOME);
      },
      choose: (patientId) => {
        setPref(profileKey(), patientId);
        if (session?.profiles.some((p) => p.patientId === patientId)) return go(HOME);
        // A profile she has just made: read the session again first.
        void loadSession()
          .then((s) => {
            session = s;
            go(HOME);
          })
          .catch(fail(t));
      },
      refresh,
    };
    try {
      if (!session) {
        if (view === "signin") return await parts.signin(start);
        return await redirect(routeHref("signin"));
      }
      if (view === "signin") return await redirect(routeHref(HOME));
      if (view === "profiles" || !patient) return await parts.profiles(start);
      const ctx: ViewCtx = {
        api,
        session,
        patient,
        lang,
        t,
        go,
        speak: (text) => speak(text, lang, { rate: 0.9 }),
        askYesNo: (prompt, opts) => ask!(prompt, lang, t, opts),
        el,
        cfg: config,
        params,
        refresh,
      };
      await (parts.views[view] ?? parts.views[HOME]!)(ctx);
    } catch (err) {
      if (my !== turn || isCancel(err)) return;
      if (err instanceof ApiErr && err.status === 401) return void refresh().catch(fail(t));
      if (err instanceof ApiErr && err.code === "forbidden") {
        // No longer shared with this account: back to the profiles it still has.
        toast(t("me.forbidden"), { tone: "warn" });
        setPref(profileKey(), "");
        return void refresh().catch(fail(t));
      }
      replace(
        el,
        failure(errorText(err, t), t("me.retry"), () => void route()),
      );
    }
  }

  /** The eye on home: details hidden before she hands the phone over, and shown again. */
  function eye(t: T): HTMLElement {
    const on = privateOn();
    const b = h(
      "button",
      {
        class: "icon-btn me-eye",
        type: "button",
        "aria-pressed": String(on),
        "aria-label": t("me.hide"),
        title: t("me.hide"),
      },
      icon(on ? "eyeOff" : "eye"),
    );
    b.addEventListener("click", () => {
      const next = !privateOn();
      setPrivate(parts.main, next);
      b.setAttribute("aria-pressed", String(next));
      b.replaceChildren(icon(next ? "eyeOff" : "eye"));
      if (next) toast(t("me.privacyOn"));
    });
    return b;
  }

  function fail(t: T) {
    return (err: unknown) => {
      if (!isCancel(err)) toast(errorText(err, t), { tone: "danger" });
    };
  }

  window.addEventListener("unhandledrejection", (e) => {
    e.preventDefault();
    console.error(e.reason);
    fail(tFor(langOf(openProfile())))(e.reason);
  });
  window.addEventListener("hashchange", () => void route());
  // A row on home: remember it, so the next screen can grow out of it.
  document.addEventListener(
    "click",
    (e) => {
      const row = (e.target as Element | null)?.closest<HTMLElement>("a.rowlink[href^='#/'], [data-grow]");
      tapped = row ? { el: row, at: Date.now() } : null;
    },
    { capture: true },
  );

  const boot = async () => {
    if (largeTextOn()) document.documentElement.classList.add("large-text");
    const lang = deviceLang();
    const t = tFor(lang);
    renderHeader(parts.header, { t, title: "", onBack: null });
    replace(parts.main, h("div", { class: "me-pad" }, h("section", { class: "me-view" }, skeleton(t))));
    try {
      cfg = await api<AppConfig>("GET", "/config");
      configureVoice({ cloudTts: cfg.tts });
      ask = createAskYesNo(cfg);
      session = await loadSession();
    } catch (err) {
      replace(
        parts.main,
        h(
          "div",
          { class: "me-pad" },
          h(
            "section",
            { class: "me-view" },
            failure(errorText(err, t), translate("me.retry", lang), () => void boot()),
          ),
        ),
      );
      return;
    }
    await route();
  };
  void boot();
}

/** A screen that could not load: what went wrong, in her words, and Try again. */
function failure(text: string, retry: string, onRetry: () => void): HTMLElement {
  return h(
    "div",
    { class: "card me-failure" },
    h("p", { role: "alert" }, icon("alert"), h("span", {}, text)),
    h("button", { class: "btn primary lg", type: "button", onclick: onRetry }, icon("reset"), retry),
  );
}

/**
 * After a move to another screen, focus goes to its first field marked `data-autofocus`, else its heading, so a
 * screen reader starts there and Tab goes on from the top.
 */
function focusStart(el: HTMLElement): void {
  const target = el.querySelector<HTMLElement>("[data-autofocus]") ?? el.querySelector<HTMLElement>("h1");
  if (!target) return;
  if (target.tagName === "H1") target.tabIndex = -1;
  target.focus({ preventScroll: true });
}
