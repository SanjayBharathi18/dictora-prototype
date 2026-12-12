import "@fontsource-variable/inter";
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

export type PageName =
  "queue" | "patients" | "consult" | "pharmacy" | "nursing" | "print" | "patient" | "record" | "inbox";

// A failure with no handler of its own (a board button, the allergy add, a lookup) still tells
// the user, instead of failing silently. A cancel on purpose stays quiet, and the same message is
// not repeated within 4 s (BUG-049).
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

/** Which role's screens a page belongs to (CH-18). The patient share page is public and has none. */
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
  if (pageRole) enterRole(pageRole);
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
        " AI-assisted transcription. Dictora records and formats — it never suggests diagnoses or medicines.",
      ),
    );
  }
  return cfg;
}

/**
 * Cloud speech is out for this session (usage limit, outage): use the browser mic from now on and
 * say so in the header badge (BUG-033).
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
  return h(
    "label",
    { class: "lang-pick", for: "patient-lang" },
    icon("languages"),
    h("span", {}, "Patients speak"),
    select,
  );
}

/**
 * "Demo sign-in" (CH-09.R1.3): pick one of the fictional doctors. Their hospital's queue and boards are
 * shown, and new visits carry their name. Only in demo mode; there is no real doctor login yet.
 */
function doctorPicker(cfg: AppConfig): HTMLElement {
  const signed = cfg.signedInDoctor;
  const none = () => h("option", { value: "" }, "Not signed in");
  const option = (id: string, name: string, hospital: string) =>
    h("option", { value: id, selected: id === signed?.id ? true : null }, `${name} · ${hospital}`);
  const select = h(
    "select",
    {
      id: "demo-doctor",
      class: "lang-select",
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
    { class: "lang-pick", for: "demo-doctor" },
    icon("stethoscope"),
    h("span", {}, "Demo sign-in"),
    select,
  );
}

/**
 * CH-12: a signed-in doctor's inbox of patient questions and emergency alerts, with the open count
 * (`[data-inbox-count]`, which the inbox page refreshes after a reply).
 */
function inboxLink(page: PageName): HTMLElement {
  const count = h("span", { class: "chip danger", "data-inbox-count": "", hidden: true });
  const a = h(
    "a",
    { href: "/inbox/", "aria-current": page === "inbox" ? "page" : null },
    icon("message"),
    "Inbox",
    count,
  );
  void api<{ open: number }>("GET", "/doctor/inbox/count")
    .then(({ open }) => {
      count.hidden = open === 0;
      replace(count, String(open));
      a.title = open ? `${open} waiting for you` : "No questions waiting";
    })
    .catch(() => undefined); // no count; the link still works
  return a;
}

function renderHeader(el: HTMLElement, cfg: AppConfig, page: PageName): void {
  el.className = "app-header";
  const role: Role = PAGE_ROLE[page] ?? "doctor";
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
    h("a", { class: "brand", href: ROLE_HOME[role] }, h("span", { class: "mark" }, icon("mic")), "Dictora"),
    h(
      "span",
      { class: "where" },
      role === "pharmacy"
        ? `Pharmacy · ${cfg.clinic.name}`
        : `${cfg.clinic.name} · ${cfg.clinic.department} · ${cfg.doctor.name}`,
    ),
    role === "pharmacy"
      ? h("nav", { "aria-label": "Pharmacy" }, link("/pharmacy/", "Orders", "pharmacy", "pill"))
      : h(
          "nav",
          { "aria-label": "Doctor" },
          link("/patients/", "Patients", "patients", "users"),
          link("/doctor/", "Queue", "queue", "clipboard"),
          link("/nursing/", "Nursing", "nursing", "syringe"),
          // CH-16: the record a patient shares with this doctor (claim by her code or QR; a guest may claim too).
          link("/record/", "Shared record", "record", "qr"),
          cfg.signedInDoctor ? inboxLink(page) : null,
        ),
    h(
      "div",
      { class: "header-tools" },
      page === "patient" || role === "pharmacy" ? null : languagePicker(cfg),
      cfg.demo && page !== "patient" && role !== "pharmacy" ? doctorPicker(cfg) : null,
      modeBadges(cfg),
      sound,
      large,
      h("a", { class: "btn sm", href: "/", onclick: () => setRole(null) }, icon("users"), "Switch role"),
    ),
  );
}
