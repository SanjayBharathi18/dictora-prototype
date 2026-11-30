import "@fontsource-variable/inter";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import { api } from "./api.ts";
import { h, icon, replace } from "./dom.ts";
import { getPatientLang, getPref, setPatientLang, setPref } from "./prefs.ts";
import { configureVoice } from "../voice/speak.ts";

export type PageName = "queue" | "consult" | "pharmacy" | "nursing" | "print" | "patient";

export async function initShell(page: PageName, opts: { banner?: boolean } = {}): Promise<AppConfig> {
  if (getPref("largeText", "off") === "on") document.documentElement.classList.add("large-text");
  const cfg = await api<AppConfig>("GET", "/config");
  configureVoice({ cloudTts: cfg.tts });
  const header = document.getElementById("app-header");
  if (header) renderHeader(header, cfg, page);
  const banner = document.getElementById("app-banner");
  if (banner && opts.banner !== false) {
    banner.className = "banner";
    replace(
      banner,
      icon("shield"),
      h(
        "span",
        {},
        h("strong", {}, "Doctor-verified record."),
        " AI-assisted transcription. Dictora records and formats — it never suggests diagnoses or medicines.",
      ),
    );
  }
  return cfg;
}

export function modeBadges(cfg: AppConfig): HTMLElement {
  const b = h("div", { class: "badges" });
  if (cfg.demo) b.append(h("span", { class: "badge", title: "Fictional patients and data" }, "Demo data"));
  if (cfg.llmMode === "live")
    b.append(h("span", { class: "badge live", title: "Gemini structures what was said" }, "Live AI"));
  else if (cfg.llmMode === "rules")
    b.append(
      h(
        "span",
        { class: "badge rules", title: "No AI key: rule-based parsing (non-AI fallback)" },
        "Rules mode",
      ),
    );
  else b.append(h("span", { class: "badge scripted" }, "Scripted"));
  b.append(
    cfg.sttProvider === "cloud"
      ? h(
          "span",
          { class: "badge live", title: "Indian-language speech-to-text and translation to English" },
          "Cloud speech",
        )
      : h(
          "span",
          { class: "badge rules", title: "No speech key: the browser's speech recognition" },
          "Browser mic",
        ),
  );
  return b;
}

function languagePicker(cfg: AppConfig): HTMLElement {
  const current = getPatientLang(cfg.defaultPatientLanguage);
  const select = h(
    "select",
    {
      id: "patient-lang",
      class: "lang-select",
      title:
        "The language your patients speak. Dictora listens in it and translates to English. The app stays in English.",
      onchange: (e: Event) => setPatientLang((e.target as HTMLSelectElement).value as LangCode),
    },
    LANGUAGES.map((l) =>
      h("option", { value: l.code, selected: l.code === current ? true : null }, `${l.name} · ${l.native}`),
    ),
  );
  return h(
    "label",
    { class: "lang-pick", for: "patient-lang" },
    icon("languages"),
    h("span", {}, "Patients speak"),
    select,
  );
}

function renderHeader(el: HTMLElement, cfg: AppConfig, page: PageName): void {
  el.className = "app-header";
  const link = (href: string, label: string, name: PageName, ic: Parameters<typeof icon>[0]) =>
    h("a", { href, "aria-current": page === name ? "page" : null }, icon(ic), label);
  const sound = h("button", {
    class: "icon-btn",
    type: "button",
    "aria-label": "Sound cues",
    title: "Sound cues on/off",
    "aria-pressed": String(getPref("sound", "on") === "on"),
  });
  sound.append(icon(getPref("sound", "on") === "on" ? "volume" : "mute"));
  sound.addEventListener("click", () => {
    const on = getPref("sound", "on") !== "on";
    setPref("sound", on ? "on" : "off");
    sound.setAttribute("aria-pressed", String(on));
    replace(sound, icon(on ? "volume" : "mute"));
  });
  const large = h("button", {
    class: "icon-btn",
    type: "button",
    "aria-label": "Large text",
    title: "Large text",
    "aria-pressed": String(getPref("largeText", "off") === "on"),
  });
  large.append(icon("text"));
  large.addEventListener("click", () => {
    const on = !document.documentElement.classList.contains("large-text");
    document.documentElement.classList.toggle("large-text", on);
    setPref("largeText", on ? "on" : "off");
    large.setAttribute("aria-pressed", String(on));
  });
  replace(
    el,
    h("a", { class: "brand", href: "/" }, h("span", { class: "mark" }, icon("mic")), "Dictora"),
    h("span", { class: "where" }, `${cfg.clinic.name} · ${cfg.clinic.department} · ${cfg.doctor.name}`),
    h(
      "nav",
      { "aria-label": "Main" },
      link("/", "Queue", "queue", "users"),
      link("/pharmacy/", "Pharmacy", "pharmacy", "pill"),
      link("/nursing/", "Nursing", "nursing", "syringe"),
    ),
    h(
      "div",
      { class: "header-tools" },
      page === "patient" ? null : languagePicker(cfg),
      modeBadges(cfg),
      sound,
      large,
    ),
  );
}
