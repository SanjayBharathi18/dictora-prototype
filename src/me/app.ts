import { api, ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { getPref, setPref } from "../lib/prefs.ts";
import { toast } from "../lib/toast.ts";
import { configureVoice, speak, stopSpeaking } from "../voice/speak.ts";
import { t as translate, type Vars } from "../../shared/i18n/t.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import type { Me, Profile } from "../../shared/schemas/platform.ts";
import { renderHeader } from "./header.ts";
import { createAskYesNo } from "./yesno.ts";
import { HOME, parseRoute, routeHref } from "./router.ts";
import { errorText, isCancel } from "./errors.ts";
import type { MeSession, Params, StartCtx, View, ViewCtx } from "./ctx.ts";

export type MeAppParts = {
  header: HTMLElement;
  main: HTMLElement;
  /** `#/<view>` → its module's `render`. A name not here opens home. */
  views: Record<string, View>;
  signin: (ctx: StartCtx) => Promise<void>;
  profiles: (ctx: StartCtx) => Promise<void>;
};

const isLang = (v: string): v is LangCode => LANGUAGES.some((l) => l.code === v);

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

/**
 * The patient app (CH-09.R6): who is signed in, which profile is open, which language, and which view
 * the hash names. Views draw themselves; this draws the frame around them (header, back, banner).
 */
export function startMeApp(parts: MeAppParts): void {
  let cfg: AppConfig | null = null;
  let session: MeSession | null = null;
  let turn = 0;
  let ask: ReturnType<typeof createAskYesNo> | null = null;

  const profileKey = () => `me.profile.${session?.account.id ?? ""}`;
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
    (lang: LangCode) =>
    (key: string, vars?: Vars): string =>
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

  async function route(): Promise<void> {
    if (!cfg) return;
    const my = ++turn;
    stopSpeaking();
    const { view, params } = parseRoute(location.hash);
    const patient = openProfile();
    const lang = langOf(patient);
    const t = tFor(lang);
    document.documentElement.lang = lang.slice(0, 2);
    document.title = `${t("me.title")} · Dictora`;
    renderHeader(parts.header, {
      cfg,
      lang,
      t,
      patient: view === "profiles" ? null : patient,
      onLang: (l) => void setLang(l).catch(fail(t)),
    });
    const el = h("section", { class: "stack" }, h("p", { class: "muted" }, t("me.loading")));
    const showBanner = Boolean(session && patient && view !== "profiles");
    replace(
      parts.main,
      showBanner && view !== HOME
        ? h("a", { class: "btn ghost me-back", href: routeHref(HOME) }, icon("left"), t("me.back"))
        : null,
      showBanner
        ? h("p", { class: "banner me-banner" }, icon("shield"), h("span", {}, t("me.banner")))
        : null,
      el,
      cfg.demo ? h("p", { class: "faint small" }, t("me.demoNote")) : null,
    );
    const start: StartCtx = {
      api,
      session,
      lang,
      t,
      el,
      cfg,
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
        history.replaceState(null, "", routeHref("signin"));
        return await route();
      }
      if (view === "signin") return go(HOME);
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
        cfg,
        params,
        refresh,
      };
      await (parts.views[view] ?? parts.views[HOME]!)(ctx);
    } catch (err) {
      if (my !== turn || isCancel(err)) return;
      if (err instanceof ApiErr && err.status === 401) return void refresh().catch(fail(t));
      if (err instanceof ApiErr && err.code === "forbidden") {
        // No longer shared with this account (R3.3): back to the profiles it still has.
        toast(t("me.forbidden"), { tone: "warn" });
        setPref(profileKey(), "");
        return void refresh().catch(fail(t));
      }
      replace(
        el,
        h("p", { role: "alert" }, errorText(err, t)),
        h(
          "button",
          { class: "btn lg", type: "button", onclick: () => void route() },
          icon("reset"),
          t("me.retry"),
        ),
      );
    }
  }

  function fail(t: (key: string, vars?: Vars) => string) {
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

  const boot = async () => {
    const lang = deviceLang();
    replace(parts.main, h("p", { class: "muted" }, translate("me.loading", lang)));
    try {
      cfg = await api<AppConfig>("GET", "/config");
      configureVoice({ cloudTts: cfg.tts });
      ask = createAskYesNo(cfg);
      session = await loadSession();
    } catch (err) {
      replace(
        parts.main,
        h("p", { role: "alert" }, errorText(err, tFor(lang))),
        h(
          "button",
          { class: "btn lg", type: "button", onclick: () => void boot() },
          icon("reset"),
          translate("me.retry", lang),
        ),
      );
      return;
    }
    await route();
  };
  void boot();
}
