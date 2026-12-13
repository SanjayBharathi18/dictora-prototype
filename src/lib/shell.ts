import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import type { DoctorListItem } from "../../shared/schemas/platform.ts";
import { LANGUAGES, languageLabel } from "../../shared/i18n/languages.ts";
import { api, ApiErr } from "./api.ts";
import { toast } from "./toast.ts";
import { h, icon, replace } from "./dom.ts";
import { getPatientLang, getPref, setPatientLang, setPref } from "./prefs.ts";
import { configureVoice } from "../voice/speak.ts";
import { enterRole, ROLE_HOME, setRole, type Role } from "./role.ts";
import { brandLink } from "./brand.ts";
import { bootCover } from "./cover.ts";

export type PageName =
  "queue" | "patients" | "consult" | "pharmacy" | "nursing" | "print" | "patient" | "record" | "inbox";

// A failure with no handler of its own (a board button, the allergy add, a lookup) still tells
// the user, instead of failing silently. A cancel on purpose stays quiet, and the same message is
// not repeated within 4 s.
let lastFailure = { text: "", at: 0 };
function reportUnhandled(e: PromiseRejectionEvent): void {
  const err: unknown = e.reason;
  if (err instanceof DOMException && err.name === "AbortError") return;
  if (err instanceof ApiErr && err.code === "aborted") return;
  e.preventDefault();
  console.error(err);
  const text = err instanceof ApiErr ? `${err.message} ${err.hint}` : "Something went wrong. Try again.";
  if (text === lastFailure.text && Date.now() - lastFailure.at < 4000) return;
  lastFailure = { text, at: Date.now() };
  toast(text, { tone: "danger" });
}

/** Which role's screens a page belongs to. The patient share page is public and has none. */
const PAGE_ROLE: Partial<Record<PageName, Role>> = {
  queue: "doctor",
  patients: "doctor",
  consult: "doctor",
  nursing: "doctor",
  print: "doctor",
  record: "doctor",
  inbox: "doctor",
  pharmacy: "pharmacy",
};

export async function initShell(page: PageName, opts: { banner?: boolean } = {}): Promise<AppConfig> {
  const pageRole = PAGE_ROLE[page];
  if (pageRole && !enterRole(pageRole)) return new Promise<AppConfig>(() => undefined); // leaving for the start page
  if (page !== "print") bootCover();
  window.addEventListener("unhandledrejection", reportUnhandled);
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
        " AI-assisted transcription. Dictora records and formats; it never suggests a diagnosis or a medicine.",
      ),
    );
  }
  return cfg;
}

/**
 * Cloud speech is out for this session (usage limit, outage): use the browser mic from now on and
 * say so in the header badge.
 */
export function useBrowserMic(cfg: AppConfig): void {
  cfg.sttProvider = "browser";
  document
    .querySelector("#app-header .badges")
    ?.replaceWith(modeBadges(cfg, "Cloud speech is unavailable right now: the browser's speech recognition"));
}

function modeBadges(
  cfg: AppConfig,
  browserMicTitle = "No speech key: the browser's speech recognition",
): HTMLElement {
  const b = h("div", { class: "badges" });
  if (cfg.demo) b.append(h("span", { class: "badge", title: "Fictional patients and data" }, "Demo data"));
  b.append(
    cfg.llmMode === "live"
      ? h("span", { class: "badge live", title: "Gemini structures what was said" }, "Live AI")
      : h(
          "span",
          { class: "badge rules", title: "No AI key: rule-based parsing (non-AI fallback)" },
          "Rules mode",
        ),
  );
  b.append(
    cfg.sttProvider === "cloud"
      ? h(
          "span",
          { class: "badge live", title: "Indian-language speech-to-text and translation to English" },
          "Cloud speech",
        )
      : h("span", { class: "badge rules", title: browserMicTitle }, "Browser mic"),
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
      h("option", { value: l.code, selected: l.code === current ? true : null }, languageLabel(l.code)),
    ),
  );
  select.setAttribute("aria-label", "Patients speak");
  return h(
    "label",
    { class: "lang-pick", for: "patient-lang", title: select.title },
    icon("languages"),
    h("span", { class: "lang-word" }, "Patients speak"),
    select,
  );
}

/**
 * "Demo sign-in": pick one of the fictional doctors. Their hospital's queue and boards are
 * shown, and new visits carry their name. Only in demo mode; there is no real doctor login yet.
 */
function doctorPicker(cfg: AppConfig): HTMLElement {
  const signed = cfg.signedInDoctor;
  const none = () => h("option", { value: "" }, "Not signed in");
  const option = (id: string, name: string, hospital: string) =>
    h("option", { value: id, selected: id === signed?.id ? true : null }, `${name}, ${hospital}`);
  const select = h(
    "select",
    {
      id: "demo-doctor",
      title: "Demo sign-in with a fictional doctor: their hospital's queue and boards are shown",
    },
    none(),
    signed ? option(signed.id, signed.name, signed.hospitalName) : null,
  );
  void api<{ doctors: DoctorListItem[] }>("GET", "/doctors")
    .then(({ doctors }) =>
      replace(select, none(), ...doctors.map((x) => option(x.id, x.name, x.hospitalName))),
    )
    .catch(() => undefined); // the list stays as it is; the header still works
  select.addEventListener("change", () => {
    select.disabled = true;
    const doctorId = select.value;
    void (doctorId ? api("POST", "/auth/doctor", { doctorId }) : api("POST", "/auth/doctor/logout", {}))
      .then(() => location.reload())
      .finally(() => (select.disabled = false));
  });
  return h(
    "label",
    { class: "item", for: "demo-doctor" },
    icon("stethoscope"),
    h("span", {}, "Demo sign-in"),
    select,
  );
}

/**
 * A signed-in doctor's inbox of patient questions and emergency alerts, with the open count
 * (`[data-inbox-count]`, which the inbox page refreshes after a reply).
 */
function inboxLink(page: PageName): HTMLElement {
  const count = h("span", { class: "count", "data-inbox-count": "", hidden: true });
  const a = h("a", { href: "/inbox/", "aria-current": page === "inbox" ? "page" : null }, "Inbox", count);
  void api<{ open: number }>("GET", "/doctor/inbox/count")
    .then(({ open }) => {
      count.hidden = open === 0;
      replace(count, String(open));
      a.title = open ? `${open} waiting for you` : "No questions waiting";
    })
    .catch(() => undefined); // no count; the link still works
  return a;
}

/** A row of the header menu with a switch: sound cues, large text. */
function switchRow(label: string, ic: Parameters<typeof icon>[0], on: boolean, set: (on: boolean) => void) {
  const id = `menu-${label.toLowerCase().replace(/\W+/g, "-")}`;
  const input = h("input", { type: "checkbox", class: "switch", id, checked: on ? true : null });
  input.addEventListener("change", () => set(input.checked));
  return h("label", { class: "item", for: id }, icon(ic), h("span", {}, label), input);
}

/**
 * The doctor's header menu: who is signed in and where, then the settings a user changes rarely. A native
 * popover, so it closes on Escape or a click outside and returns focus to its button.
 */
function headerMenu(cfg: AppConfig, page: PageName): HTMLElement[] {
  // Demo mode with no doctor picked: claim no one's name. The shared record treats this as a guest and the
  // inbox asks for a sign-in, so the header must not show a doctor's initials (record-inbox report).
  const signedOut = cfg.demo && !cfg.signedInDoctor;
  const name = signedOut ? "Not signed in" : (cfg.signedInDoctor?.name ?? cfg.doctor.name);
  const initials = name
    .replace(/^Dr\.?\s+/i, "")
    .split(/\s+/)
    .map((w) => w.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const button = h(
    "button",
    {
      class: "who",
      type: "button",
      popovertarget: "header-menu",
      "aria-label": "Menu: sound, large text, sign-in and role",
      title: "Menu",
    },
    h("span", { class: "av", "aria-hidden": "true" }, signedOut ? icon("person") : initials),
    h("span", { class: "who-name" }, signedOut ? "Sign in" : name),
    icon("expand"),
  );
  const menu = h(
    "div",
    { id: "header-menu", class: "menu", popover: "auto", role: "group", "aria-label": "Menu" },
    h(
      "div",
      { class: "menu-head" },
      h("strong", {}, name),
      h(
        "span",
        {},
        signedOut
          ? "Pick a demo doctor below to see their inbox"
          : `${cfg.clinic.name}, ${cfg.clinic.department}`,
      ),
    ),
    switchRow("Sound cues", "volume", getPref("sound", "on") === "on", (on) =>
      setPref("sound", on ? "on" : "off"),
    ),
    switchRow("Large text", "text", getPref("largeText", "off") === "on", (on) => {
      const root = document.documentElement;
      root.classList.add("switching");
      root.classList.toggle("large-text", on);
      setPref("largeText", on ? "on" : "off");
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("switching")));
    }),
    cfg.demo && page !== "patient" ? doctorPicker(cfg) : null,
    h("hr"),
    h(
      "a",
      { class: "item", href: "/nursing/", "aria-current": page === "nursing" ? "page" : null },
      icon("syringe"),
      h("span", {}, "Nursing board"),
    ),
    h(
      "a",
      {
        class: "item",
        href: "/",
        onclick: () => setRole(null), // back to the start page, with no cover
      },
      icon("users"),
      h("span", {}, "Switch role"),
    ),
  );
  return [button, menu];
}

function renderHeader(el: HTMLElement, cfg: AppConfig, page: PageName): void {
  el.className = "app-header";
  // The pharmacy's header is the mark and the page's name, nothing else: it has one page, so no links, and the
  // board shows no AI or microphone output, so no mode badges qualify anything there (docs/safety.md).
  if (PAGE_ROLE[page] === "pharmacy") {
    replace(el, brandLink(ROLE_HOME.pharmacy), h("h1", { class: "app-title" }, "Pharmacy"));
    return;
  }
  const link = (href: string, label: string, name: PageName) =>
    h("a", { href, "aria-current": page === name ? "page" : null }, label);
  replace(
    el,
    brandLink(ROLE_HOME.doctor),
    h(
      "nav",
      { "aria-label": "Doctor" },
      link("/doctor/", "Queue", "queue"),
      link("/patients/", "Patients", "patients"),
      cfg.signedInDoctor ? inboxLink(page) : null,
      // The record a patient shares with this doctor (claim by her code or QR; a guest may claim too).
      link("/record/", "Shared record", "record"),
    ),
    h(
      "div",
      { class: "header-tools" },
      // The language the patients speak matters where a consultation starts: the queue and the consult.
      page === "queue" || page === "consult" ? languagePicker(cfg) : null,
      modeBadges(cfg),
      ...headerMenu(cfg, page),
    ),
  );
}
