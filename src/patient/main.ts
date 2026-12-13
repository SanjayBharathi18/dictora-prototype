import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/takehome.css";
import { api, ApiErr } from "../lib/api.ts";
import { bootCover } from "../lib/cover.ts";
import { $, h, icon, param, replace } from "../lib/dom.ts";
import { getPref } from "../lib/prefs.ts";
import { configureVoice } from "../voice/speak.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import { t } from "../../shared/i18n/t.ts";
import { tickClock } from "./clock.ts";
import { createTakeHome, logo, type Share } from "./view.ts";

bootCover();
// Large text, when she chose it in her Dictora app on this phone.
if (getPref("me.largeText", "off") === "on") document.documentElement.classList.add("large-text");

// The page sits in the phone stage (index.html): the top bar, then the one scrolling part.
const parts = { top: $("#th-top"), main: $("#main") };
const code = param("code") ?? "";
replace(parts.top, logo());
tickClock($("#th-clock"));

/** Before her record loads: the language picked on this phone, else the browser's, else English. */
function deviceLang(): LangCode {
  const stored = getPref("me.lang", "");
  const hit =
    LANGUAGES.find((l) => l.code === stored) ??
    LANGUAGES.find((l) =>
      (navigator.languages ?? []).some((n) => n.slice(0, 2).toLowerCase() === l.code.slice(0, 2)),
    );
  return hit?.code ?? "en-IN";
}

async function open(): Promise<void> {
  try {
    const cfg = await api<AppConfig>("GET", "/config").catch(() => null);
    configureVoice({ cloudTts: cfg?.tts ?? false });
    const data = await api<Share>("GET", `/share/${encodeURIComponent(code)}`);
    await createTakeHome(parts, code, data, param("lang")).start();
  } catch (err) {
    const lang = deviceLang();
    const offline = !(err instanceof ApiErr) || err.status === 0 || err.code === "bad_response";
    document.documentElement.lang = lang.slice(0, 2);
    replace(parts.top, logo());
    replace(
      parts.main,
      h("div", { class: "p-pad th-fail" }, [
        h("p", { class: "th-fail-icon", "aria-hidden": "true" }, icon(offline ? "refresh" : "qr")),
        h("h1", {}, offline ? t("me.offline", lang) : err.message),
        // The server's hint for a code it does not know is for the doctor's screens; an expired link's is hers.
        offline || err.code === "not_found" ? null : h("p", {}, err.hint),
        offline
          ? h(
              "button",
              { type: "button", class: "btn primary lg", onclick: () => void open() },
              t("me.retry", lang),
            )
          : null,
      ]),
    );
  }
}

await open();
