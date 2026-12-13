import { h, icon, replace } from "../lib/dom.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import type { Vars } from "../../shared/i18n/t.ts";
import { langMenu } from "./lang-menu.ts";

type T = (key: string, vars?: Vars) => string;

/** The language of the app before a profile is open: the language menu (lang-menu.ts) in the bar. */
export function langPicker(o: {
  id: string;
  lang: LangCode;
  t: T;
  onLang: (lang: LangCode) => void;
}): HTMLElement {
  return langMenu({
    id: o.id,
    label: o.t("me.settings.appLanguage"),
    value: o.lang,
    options: LANGUAGES.map((l) => ({ value: l.code, label: l.native })),
    onPick: (v) => o.onLang(v as LangCode),
  });
}

/**
 * The patient app's top bar: Back on every screen the tab bar does not open, and the
 * screen's title, which fades in as its big heading scrolls away (app.ts sets `--title-in`). Tools sit at the end:
 * the eye on home, and the app's language before a profile is open. Nothing else: no brand, no badges.
 */
export function renderHeader(
  el: HTMLElement,
  o: {
    t: T;
    /** The screen's title (its heading's words); empty until the screen has drawn. */
    title: string;
    /** Back, or null on the tab bar's screens and before sign-in. */
    onBack: (() => void) | null;
    tools?: (HTMLElement | null)[];
  },
): HTMLElement {
  const title = h("span", { class: "me-top-title", id: "me-top-title", "aria-hidden": "true" }, o.title);
  replace(
    el,
    h(
      "div",
      { class: "me-top-in" },
      o.onBack
        ? h(
            "button",
            {
              class: "icon-btn me-back",
              type: "button",
              "aria-label": o.t("me.back"),
              title: o.t("me.back"),
              onclick: o.onBack,
            },
            icon("left"),
          )
        : null,
      title,
      h("span", { class: "me-top-sp" }),
      ...(o.tools ?? []),
    ),
  );
  return title;
}
