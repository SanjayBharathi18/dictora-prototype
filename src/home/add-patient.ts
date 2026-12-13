import { AI_TIMEOUT_MS, api, ApiErr } from "../lib/api.ts";
import { useBrowserMic } from "../lib/shell.ts";
import { $, h, icon, replace } from "../lib/dom.ts";
import { fmtDate } from "../lib/format.ts";
import { getPatientLang } from "../lib/prefs.ts";
import { toast } from "../lib/toast.ts";
import { createDictationBox, type DictationSource } from "../voice/dictation-box.ts";
import { listenOnce, speechRecognitionAvailable } from "../voice/webspeech.ts";
import { listenOnceCloud } from "../voice/cloud.ts";
import { micProblem } from "../voice/mic-errors.ts";
import { earcon } from "../voice/earcons.ts";
import { createSttFallback } from "../voice/stt-fallback.ts";
import { LANGUAGES, languageLabel } from "../../shared/i18n/languages.ts";
import { parseQuickAdd } from "../../shared/parse/quick-add.ts";
import type { LlmQuickAdd } from "../../shared/schemas/llm.ts";
import type { AppConfig, Patient, PatientSummary, Visit } from "../../shared/schemas/api.ts";
import { facts } from "./queue-model.ts";

/**
 * "Add patient by voice" (docs/product.md): the dialog in src/doctor/index.html. One sentence, said into the in-app
 * mic or dictated with Wispr Flow, fills the form; a returning patient is found by phone, ABHA or name.
 */
export function createAddPatient(opts: {
  cfg: AppConfig;
  /** The button that opens the dialog. */
  trigger: HTMLElement;
  /** The token the form offers: the next free one today. */
  suggestToken: () => number;
  /** After the patient has joined today's queue. */
  onAdded: (visit: Visit) => Promise<void>;
}): void {
  const { cfg } = opts;
  opts.trigger.prepend(icon("mic"));
  opts.trigger.addEventListener("click", () => open());
  const form = $("#add-form") as HTMLFormElement;
  const dialog = $("#add-dialog") as HTMLDialogElement;
  const lookupEl = $("#lookup-result");
  const errorEl = $("#add-error");
  const langSelect = form.elements.namedItem("language") as HTMLSelectElement;
  for (const l of LANGUAGES) langSelect.append(h("option", { value: l.code }, languageLabel(l.code)));
  for (const b of form.querySelectorAll<HTMLButtonElement>(".icon-btn[data-close]"))
    b.replaceChildren(icon("x"));

  let chosenPatient: Patient | null = null;
  let lookupTimer: number | undefined;

  const quick = createDictationBox({
    id: "quick-add",
    label: "Quick add by voice",
    placeholder: "Token 14, Ramesh Kumar, 45, male, phone 98450 12345, Hindi",
    onSubmit: (text, source) => quickAdd(text, source),
  });
  const quickMic = h(
    "button",
    { class: "btn speak", type: "button", "aria-label": "Speak with the in-app mic" },
    icon("mic"),
    "Speak",
  );
  quickMic.addEventListener("click", () => void quickListen());
  replace($("#quick-row"), h("div", { class: "grow" }, quick.el), quickMic);

  form.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    t.classList.remove("ai-filled");
    t.dataset["touched"] = "1"; // typed by hand: a later AI result never overwrites it
    if (["phone", "name", "ageYears", "abha"].includes(t.name)) scheduleLookup();
  });

  // "Add to queue" is the form's only submit button, so Enter in a field adds the patient. ✕ and
  // Cancel used to come first and close the dialog, losing what was typed.
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void addToQueue();
  });
  for (const b of form.querySelectorAll<HTMLButtonElement>("[data-close]"))
    b.addEventListener("click", () => dialog.close());

  document.addEventListener("keydown", (e) => {
    if (e.key === "F2" && dialog.open) {
      e.preventDefault();
      void quickListen();
    }
  });

  function open(): void {
    form.reset();
    for (const el of form.querySelectorAll<HTMLElement>("[data-touched]")) delete el.dataset["touched"];
    for (const el of form.querySelectorAll(".ai-filled")) el.classList.remove("ai-filled");
    chosenPatient = null;
    replace(lookupEl);
    errorEl.textContent = "";
    field("tokenNo").value = String(opts.suggestToken());
    langSelect.value = getPatientLang(cfg.defaultPatientLanguage);
    dialog.showModal();
    quick.focus();
  }

  function field(name: string): HTMLInputElement {
    return form.elements.namedItem(name) as HTMLInputElement;
  }

  const sttFallback = createSttFallback();

  /** The mic did not start: say why, in words the user can act on. */
  function showMicProblem(err: unknown): void {
    const p = micProblem(err);
    toast(`${p.title}. ${p.hint}`, { tone: "danger", ms: 8000 });
  }

  function listening(on: boolean): void {
    quickMic.classList.toggle("listening", on);
    quickMic.setAttribute("aria-pressed", String(on));
  }

  async function quickListen(): Promise<void> {
    if (cfg.sttProvider === "cloud") {
      listening(true);
      earcon.start();
      // Typed text stays in the box while the mic shows its status.
      quick.startLive();
      quick.setInterim("Listening…");
      let failed: unknown = null;
      let micFailed: unknown = null;
      const t = await listenOnceCloud("en-IN", 12000, {
        mode: "dictation",
        onStatus: (s) => quick.setInterim(s),
        onError: (err) => (failed = err),
        onMicError: (err) => (micFailed = err),
      });
      earcon.stop();
      listening(false);
      quick.setInterim("");
      if (micFailed) {
        showMicProblem(micFailed);
      } else if (t?.english) {
        sttFallback.succeeded();
        await quickAdd(t.english, "cloud");
      } else if (failed && sttFallback.failed(failed)) {
        // Cloud speech is out (usage limit, outage): the next tap uses the browser mic.
        useBrowserMic(cfg);
        toast(
          speechRecognitionAvailable()
            ? "Cloud speech is unavailable right now, so Dictora switched to the browser mic. Tap Speak again."
            : "Cloud speech is unavailable right now. Type the details, or dictate with Wispr Flow.",
          { tone: "warn", ms: 8000 },
        );
      } else toast("Didn't hear anything. Tap Speak and try again.");
      return;
    }
    if (!speechRecognitionAvailable()) {
      toast("The in-app mic needs Chrome or Edge. Wispr Flow dictation and typing still work.", {
        tone: "warn",
      });
      return;
    }
    listening(true);
    earcon.start();
    quick.startLive();
    let refused = false;
    const text = await listenOnce(
      "en-IN",
      10000,
      (t) => quick.setInterim(t),
      undefined,
      () => (refused = true),
    );
    earcon.stop();
    listening(false);
    quick.setInterim("");
    if (refused) showMicProblem("not-allowed");
    else if (text) await quickAdd(text, "webspeech");
    else toast("Didn't hear anything. Tap Speak and try again.");
  }

  async function quickAdd(text: string, source: DictationSource): Promise<void> {
    let fields: LlmQuickAdd = parseQuickAdd(text);
    fill(fields);
    try {
      const r = await api<{ fields: LlmQuickAdd; mode: string }>(
        "POST",
        "/ai/quick-add",
        { text },
        { timeoutMs: AI_TIMEOUT_MS },
      );
      fields = r.fields;
      fill(fields);
    } catch {
      /* rules result already shown */
    }
    toast(`Heard: “${text}”${source === "wispr" ? " (via Wispr Flow)" : ""}`);
    await doLookup();
  }

  function fill(f: LlmQuickAdd): void {
    const set = (name: string, v: string | number | null) => {
      if (v == null || v === "") return;
      const el = field(name);
      if (el.dataset["touched"]) return;
      el.value = String(v);
      el.classList.add("ai-filled");
    };
    set("tokenNo", f.tokenNo);
    set("name", f.name);
    set("ageYears", f.ageYears);
    set("sex", f.sex);
    set("phone", f.phone);
    set("abha", f.abha);
    set("language", f.language);
  }

  function scheduleLookup(): void {
    clearTimeout(lookupTimer);
    lookupTimer = window.setTimeout(() => void doLookup(), 400);
  }

  async function doLookup(): Promise<void> {
    const phone = field("phone").value.replace(/\D/g, "");
    const abha = field("abha").value.replace(/\D/g, "");
    const name = field("name").value.trim();
    const age = Number(field("ageYears").value) || null;
    if (phone.length !== 10 && abha.length !== 14 && name.length < 3) return;
    const r = await api<{ matches: PatientSummary[] }>("POST", "/patients/lookup", {
      phone: phone.length === 10 ? phone : null,
      abha: abha.length === 14 ? abha : null,
      name: name || null,
      age,
    });
    renderLookup(r.matches);
  }

  function renderLookup(matches: PatientSummary[]): void {
    if (!matches.length) {
      chosenPatient = null;
      replace(
        lookupEl,
        h("p", { class: "lookup-new" }, icon("userPlus"), "New patient. A new record will be created."),
      );
      return;
    }
    replace(
      lookupEl,
      h("p", { class: "lookup-title" }, matches.length === 1 ? "Returning patient" : "Returning patients"),
      matches.map((m) => {
        const card = h(
          "div",
          { class: "match-card" },
          h(
            "div",
            { class: "match-who" },
            h("strong", {}, m.patient.name),
            h("span", { class: "muted" }, facts(m.patient), " ", h("span", { class: "mono" }, m.patient.mrn)),
            m.patient.allergies.length
              ? h(
                  "span",
                  { class: "chip danger sm" },
                  icon("alert"),
                  `Allergy: ${m.patient.allergies.join(", ")}`,
                )
              : null,
            m.lastVisit ? lastVisitLine(m.lastVisit) : null,
          ),
          h(
            "button",
            {
              class: "btn sm outline",
              type: "button",
              onclick: () => usePatient(m.patient, card),
            },
            "Use this profile",
          ),
        );
        return card;
      }),
    );
    if (matches.length === 1 && field("phone").value.replace(/\D/g, "") === matches[0]!.patient.phone) {
      usePatient(matches[0]!.patient, lookupEl.querySelector(".match-card") as HTMLElement);
    }
  }

  /** "Last visit 14 Oct 2026: diagnosis. Medicines", kept to two lines; the full text is in the tooltip. */
  function lastVisitLine(v: NonNullable<PatientSummary["lastVisit"]>): HTMLElement {
    const dx = v.diagnosis.join("; ") || "no diagnosis recorded";
    const text = `Last visit ${fmtDate(v.date)}: ${dx}${v.rx.length ? `. ${v.rx.join(", ")}` : ""}`;
    return h("span", { class: "muted small match-last", title: text }, text);
  }

  function usePatient(p: Patient, card?: HTMLElement): void {
    chosenPatient = p;
    for (const c of lookupEl.querySelectorAll(".match-card")) {
      c.classList.remove("chosen");
      const b = c.querySelector("button");
      if (b) b.textContent = "Use this profile";
    }
    card?.classList.add("chosen");
    const b = card?.querySelector("button");
    if (b) b.replaceChildren(icon("check"), "Chosen");
    field("name").value = p.name;
    field("ageYears").value = p.ageYears == null ? "" : String(p.ageYears);
    (form.elements.namedItem("sex") as HTMLSelectElement).value = p.sex ?? "";
    langSelect.value = p.preferredLanguage;
  }

  async function addToQueue(): Promise<void> {
    errorEl.textContent = "";
    const tokenNo = Number(field("tokenNo").value);
    const name = field("name").value.trim();
    if (!tokenNo || !name) {
      errorEl.textContent = "Token and name are needed. Say them again or type them.";
      return;
    }
    const submit = $("#add-submit") as HTMLButtonElement;
    submit.disabled = true;
    let visit: Visit;
    try {
      let patientId = chosenPatient?.id;
      if (!patientId) {
        const phone = field("phone").value.replace(/\D/g, "");
        const abha = field("abha").value.replace(/\D/g, "");
        const p = await api<Patient>("POST", "/patients", {
          name,
          ageYears: Number(field("ageYears").value) || null,
          sex: ((form.elements.namedItem("sex") as HTMLSelectElement).value || null) as
            "M" | "F" | "O" | null,
          phone: phone.length === 10 ? phone : null,
          abhaNumber: abha.length === 14 ? abha : null,
          preferredLanguage: langSelect.value,
        });
        patientId = p.id;
      }
      visit = await api<Visit>("POST", "/visits", { patientId, tokenNo });
    } catch (err) {
      errorEl.textContent =
        err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not add the patient. Try again.";
      return;
    } finally {
      submit.disabled = false;
    }
    dialog.close();
    toast(`Token ${tokenNo}, ${name}, joined the queue.`);
    await opts.onAdded(visit);
  }
}
