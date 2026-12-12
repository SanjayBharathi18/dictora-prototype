import { h, icon, replace } from "../lib/dom.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import type { Profile } from "../../shared/schemas/platform.ts";
import type { Vars } from "../../shared/i18n/t.ts";
import { relationText } from "./relations.ts";
import { setRole } from "../lib/role.ts";

/**
 * The patient app's header: the brand, whose record is open, the language switcher and the honest
 * badges (C7, C9): "Demo data", the AI mode and the speech path, in her language.
 */
export function renderHeader(
  el: HTMLElement,
  o: {
    cfg: AppConfig;
    lang: LangCode;
    t: (key: string, vars?: Vars) => string;
    patient: Profile | null;
    onLang: (lang: LangCode) => void;
  },
): void {
  const { cfg, t } = o;
  const select = h(
    "select",
    { id: "me-lang", class: "lang-select", "aria-label": t("me.language") },
    LANGUAGES.map((l) => h("option", { value: l.code, selected: l.code === o.lang ? true : null }, l.native)),
  );
  select.addEventListener("change", () => o.onLang(select.value as LangCode));
  const badges = h("div", { class: "badges" });
  if (cfg.demo) badges.append(h("span", { class: "badge" }, t("me.badge.demo")));
  badges.append(
    cfg.llmMode === "live"
      ? h("span", { class: "badge live" }, t("me.badge.live"))
      : h("span", { class: "badge rules" }, t("me.badge.rules")),
    cfg.sttProvider === "cloud"
      ? h("span", { class: "badge live" }, t("me.badge.cloudSpeech"))
      : h("span", { class: "badge rules" }, t("me.badge.browserMic")),
  );
  replace(
    el,
    h(
      "div",
      { class: "row between" },
      h("a", { class: "brand", href: "#/home" }, h("span", { class: "mark" }, icon("heart")), "Dictora"),
      h(
        "label",
        { class: "lang-pick", for: "me-lang" },
        icon("languages"),
        h("span", { class: "visually-hidden" }, t("me.language")),
        select,
      ),
      h("a", { class: "btn sm", href: "/", onclick: () => setRole(null) }, icon("users"), t("me.switchRole")),
    ),
    o.patient
      ? h(
          "p",
          { class: "me-who" },
          icon(o.patient.role === "self" ? "house" : "users"),
          h("strong", {}, o.patient.name),
          o.patient.role === "family"
            ? h(
                "span",
                { class: "muted small" },
                t("me.profiles.shared", { relation: relationText(o.patient.relation, t) }),
              )
            : null,
        )
      : null,
    badges,
  );
}
