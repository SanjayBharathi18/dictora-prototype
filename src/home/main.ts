import "../styles/home.css";
import { initShell, useBrowserMic } from "../lib/shell.ts";
import { AI_TIMEOUT_MS, api, ApiErr } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { $, h, icon, param, replace } from "../lib/dom.ts";
import { fmtDate, fmtDuration, sexLabel } from "../lib/format.ts";
import { toast } from "../lib/toast.ts";
import { clearStaleTour, createCoach, handOffTour, setTour, tourLocked } from "../lib/coach.ts";
import { createDictationBox, type DictationSource } from "../voice/dictation-box.ts";
import { listenOnce, speechRecognitionAvailable } from "../voice/webspeech.ts";
import { listenOnceCloud } from "../voice/cloud.ts";
import { micProblem } from "../voice/mic-errors.ts";
import { getPatientLang } from "../lib/prefs.ts";
import { earcon } from "../voice/earcons.ts";
import { createSttFallback } from "../voice/stt-fallback.ts";
import { wait } from "../voice/scripted.ts";
import { LANGUAGES, languageName } from "../../shared/i18n/languages.ts";
import { parseQuickAdd } from "../../shared/parse/quick-add.ts";
import type { LlmQuickAdd } from "../../shared/schemas/llm.ts";
import type {
  Patient,
  PatientSummary,
  QueueRow,
  QueueStats,
  TourStart,
  Visit,
} from "../../shared/schemas/api.ts";
import { DEMO } from "../../shared/demo/script.ts";

const cfg = await boot(() => initShell("queue"));

const form = $("#add-form") as HTMLFormElement;
const dialog = $("#add-dialog") as HTMLDialogElement;
const lookupEl = $("#lookup-result");
const errorEl = $("#add-error");
const langSelect = form.elements.namedItem("language") as HTMLSelectElement;
for (const l of LANGUAGES) langSelect.append(h("option", { value: l.code }, `${l.name} · ${l.native}`));

let rows: QueueRow[] = [];
let today = "";
/** The server's next free token at the signed-in doctor's hospital (CH-09). */
let nextToken: number | null = null;
let chosenPatient: Patient | null = null;
let lookupTimer: number | undefined;

const quick = createDictationBox({
  id: "quick-add",
  label: "Quick add by voice",
  placeholder: "Hold Ctrl+Win and say: Token 14, Ramesh Kumar, 45, male, phone 98450 12345",
  onSubmit: (text, source) => quickAdd(text, source),
});
const quickMic = h(
  "button",
  { class: "btn lg", type: "button", "aria-label": "Speak with the in-app mic" },
  icon("mic"),
  "Speak",
);
quickMic.addEventListener("click", () => void quickListen());
replace($("#quick-row"), h("div", { class: "grow" }, quick.el), quickMic);

$("#add-btn").addEventListener("click", () => openAdd());
const tourBtn = $("#tour-btn") as HTMLButtonElement;
// The tour needs the demo data and /api/demo/tour (BUG-019).
if (cfg.demo) tourBtn.addEventListener("click", () => void startTour());
else tourBtn.hidden = true;
// On a shared public link, only the team resets, from /?admin=1 with the admin code (BUG-064).
if (cfg.demo && (!cfg.hosted || param("admin") === "1")) {
  const reset = $("#reset-btn");
  reset.hidden = false;
  reset.addEventListener("click", () => void resetDemoData());
}

async function resetDemoData(): Promise<void> {
  const headers: Record<string, string> = {};
  if (cfg.hosted) {
    const code = window.prompt("Demo admin code");
    if (!code) return;
    headers["x-demo-admin"] = code;
  }
  try {
    await api("POST", "/demo/reset", undefined, { headers });
    toast("Demo data reset.");
    await load();
  } catch (err) {
    toast(err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not reset the demo data.", {
      tone: "danger",
    });
  }
}

form.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  t.classList.remove("ai-filled");
  t.dataset["touched"] = "1"; // typed by hand: a later AI result never overwrites it (BUG-052)
  if (["phone", "name", "ageYears", "abha"].includes(t.name)) scheduleLookup();
});

// "Add to queue" is the form's only submit button, so Enter in a field adds the patient. ✕ and
// Cancel used to come first and close the dialog, losing what was typed (BUG-026).
form.addEventListener("submit", (e) => {
  e.preventDefault();
  void addToQueue(false);
});
for (const b of form.querySelectorAll<HTMLButtonElement>("[data-close]"))
  b.addEventListener("click", () => dialog.close());

document.addEventListener("keydown", (e) => {
  if (e.key === "F2" && dialog.open && !tourLocked()) {
    e.preventDefault();
    void quickListen();
  }
});

await boot(load);
// The queue never resumes a tour on its own: coming back mid-tour (or reloading) just ends it (BUG-019).
if (clearStaleTour()) {
  toast("The judge tour stopped. Start it again whenever you like.");
} else if (cfg.demo && param("tour") === "1") {
  history.replaceState(null, "", location.pathname);
  void startTour();
}

// A signed-in demo doctor sees their own hospital's queue (CH-09.R1.4).
if (cfg.signedInDoctor) {
  const chip = $("#queue-hospital");
  chip.textContent = cfg.signedInDoctor.hospitalName;
  chip.hidden = false;
}

async function load(): Promise<void> {
  const q = await api<{
    date: string;
    visits: QueueRow[];
    total?: number;
    stats: QueueStats;
    nextToken?: number;
  }>("GET", "/queue");
  rows = q.visits;
  today = q.date;
  nextToken = q.nextToken ?? null;
  const days = new Set(rows.map((r) => r.visit.visitDate)).size;
  const span = `${rows.length} ${rows.length === 1 ? "visit" : "visits"} over ${days} ${days === 1 ? "day" : "days"}`;
  // A long-running shared demo lists only the latest visits (BUG-101).
  $("#queue-date").textContent =
    q.total && q.total > rows.length ? `· latest ${span} (of ${q.total})` : `· all days (${span})`;
  renderStats(q.stats);
  renderQueue();
}

function renderStats(s: QueueStats): void {
  const tile = (value: string, label: string, accent = false) =>
    h(
      "div",
      { class: `stat ${accent ? "accent" : ""}` },
      h("span", { class: "value" }, value),
      h("span", { class: "label" }, label),
    );
  replace(
    $("#stats"),
    tile(String(s.waiting), "Waiting"),
    tile(String(s.done), "Seen today"),
    tile(fmtDuration(s.avgConsultSec), "Avg consultation (min:s)"),
    tile(`${s.minutesSavedToday} min`, "Saved today vs 4-min baseline", true),
    tile(s.aiEditRate == null ? "—" : `${Math.round(s.aiEditRate * 100)}%`, "AI fields edited by doctor"),
  );
  const proj = $("#projection");
  const avg = s.avgConsultSec ?? 240;
  if (s.waiting) {
    const finish = new Date(Date.now() + s.waiting * avg * 1000);
    proj.textContent = `At current pace the queue clears by ${finish.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
  } else proj.textContent = "";
}

function renderQueue(): void {
  const tbody = $("#queue tbody");
  if (!rows.length) {
    replace(
      tbody,
      h(
        "tr",
        {},
        h(
          "td",
          { colspan: 8, class: "empty" },
          "No patients yet. Tap “Add patient by voice” and say the token, name, age and sex.",
        ),
      ),
    );
    return;
  }
  const next = rows.find((r) => r.visit.status === "waiting");
  replace(
    tbody,
    rows.map((r) => {
      const v = r.visit;
      const status =
        v.status === "done"
          ? h("span", { class: "chip done" }, icon("check"), `Done · ${fmtDuration(v.durationSeconds)}`)
          : v.status === "in_consultation"
            ? h("span", { class: "chip in_consultation" }, icon("stethoscope"), "In consultation")
            : v.status === "no_show"
              ? h(
                  "span",
                  { class: "chip no_show", title: "Waited on an earlier day and was not seen" },
                  "No-show",
                )
              : h("span", { class: "chip waiting" }, icon("clock"), "Waiting");
      // A no-show belongs to its own day: add the patient to today's queue instead (BUG-089).
      const action =
        v.status === "no_show"
          ? null
          : v.status === "done"
            ? h("a", { class: "btn sm", href: `/consult/?visit=${v.id}` }, "View")
            : h(
                "a",
                { class: `btn ${v === next?.visit ? "primary" : ""}`, href: `/consult/?visit=${v.id}` },
                v.status === "in_consultation" ? "Resume" : "Start",
                icon("right"),
              );
      return h(
        "tr",
        {},
        h(
          "td",
          { class: "num date" },
          v.visitDate === today ? h("strong", {}, "Today") : fmtDate(v.visitDate),
        ),
        h("td", {}, h("span", { class: "token" }, v.tokenNo)),
        h(
          "td",
          {},
          h("strong", {}, r.patient.name),
          r.returning
            ? h(
                "span",
                { class: "chip info returning", title: "Returning patient" },
                icon("history"),
                "Returning",
              )
            : null,
          r.patient.allergies.length
            ? h("span", { class: "chip danger" }, `Allergy: ${r.patient.allergies.join(", ")}`)
            : null,
        ),
        h("td", { class: "num" }, r.patient.ageYears ?? "—"),
        h("td", {}, sexLabel(r.patient.sex)),
        h("td", {}, languageName(r.patient.preferredLanguage)),
        h("td", {}, status),
        h("td", { class: "actions" }, action),
      );
    }),
  );
}

function openAdd(): void {
  form.reset();
  for (const el of form.querySelectorAll<HTMLElement>("[data-touched]")) delete el.dataset["touched"];
  chosenPatient = null;
  replace(lookupEl);
  errorEl.textContent = "";
  // Tokens are per day: only today's visits decide the next free token.
  const todays = rows.filter((r) => r.visit.visitDate === today).map((r) => r.visit.tokenNo);
  const used = new Set(todays);
  let t = Math.max(0, ...todays) + 1;
  while (used.has(t)) t++;
  // Another hospital's tokens are not on this queue: a signed-in doctor gets the server's (CH-09).
  if (cfg.signedInDoctor && nextToken) t = nextToken;
  field("tokenNo").value = String(t);
  langSelect.value = getPatientLang(cfg.defaultPatientLanguage);
  dialog.showModal();
  quick.focus();
}

function field(name: string): HTMLInputElement {
  return form.elements.namedItem(name) as HTMLInputElement;
}

const sttFallback = createSttFallback();

/** The mic did not start: say why, in words the user can act on (BUG-046). */
function showMicProblem(err: unknown): void {
  const p = micProblem(err);
  toast(`${p.title}. ${p.hint}`, { tone: "danger", ms: 8000 });
}

async function quickListen(): Promise<void> {
  if (cfg.sttProvider === "cloud") {
    quickMic.classList.add("listening");
    earcon.start();
    // Typed text stays in the box while the mic shows its status (BUG-025).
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
    quickMic.classList.remove("listening");
    quick.setInterim("");
    if (micFailed) {
      showMicProblem(micFailed);
    } else if (t?.english) {
      sttFallback.succeeded();
      await quickAdd(t.english, "cloud");
    } else if (failed && sttFallback.failed(failed)) {
      // Cloud speech is out (usage limit, outage): the next tap uses the browser mic (BUG-033).
      useBrowserMic(cfg);
      toast(
        speechRecognitionAvailable()
          ? "Cloud speech is unavailable right now, so Dictora switched to the browser mic. Tap Speak again."
          : "Cloud speech is unavailable right now. Type the details, or dictate with Wispr Flow.",
        { tone: "warn", ms: 8000 },
      );
    } else toast("Didn't hear anything — tap Speak and try again.");
    return;
  }
  if (!speechRecognitionAvailable()) {
    toast("The in-app mic needs Chrome or Edge. Wispr Flow dictation and typing still work.", {
      tone: "warn",
    });
    return;
  }
  quickMic.classList.add("listening");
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
  quickMic.classList.remove("listening");
  quick.setInterim("");
  if (refused) showMicProblem("not-allowed");
  else if (text) await quickAdd(text, "webspeech");
  else toast("Didn't hear anything — tap Speak and try again.");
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
  toast(`Heard: “${text}”${source === "wispr" ? " · via Wispr Flow" : ""}`);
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
      h("p", { class: "chip info" }, icon("userPlus"), "New patient — a new record will be created."),
    );
    return;
  }
  replace(
    lookupEl,
    h("p", { class: "eyebrow" }, "Returning patient found"),
    matches.map((m) => {
      const card = h(
        "div",
        { class: "match-card" },
        h(
          "div",
          {},
          h("strong", {}, m.patient.name),
          ` · ${m.patient.ageYears ?? "—"} ${m.patient.sex ?? ""} · ${m.patient.mrn} · ${languageName(m.patient.preferredLanguage)}`,
          m.patient.allergies.length
            ? h("span", { class: "chip danger" }, `Allergy: ${m.patient.allergies.join(", ")}`)
            : null,
          m.lastVisit
            ? h(
                "div",
                { class: "muted" },
                `Last visit ${fmtDate(m.lastVisit.date)}: ${m.lastVisit.diagnosis.join("; ") || "—"} · ${m.lastVisit.rx.join(", ")}`,
              )
            : null,
        ),
        h(
          "button",
          {
            class: "btn",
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

function usePatient(p: Patient, card?: HTMLElement): void {
  chosenPatient = p;
  for (const c of lookupEl.querySelectorAll(".match-card")) c.classList.remove("chosen");
  card?.classList.add("chosen");
  field("name").value = p.name;
  field("ageYears").value = p.ageYears == null ? "" : String(p.ageYears);
  (form.elements.namedItem("sex") as HTMLSelectElement).value = p.sex ?? "";
  langSelect.value = p.preferredLanguage;
}

async function addToQueue(startNow: boolean): Promise<Visit | null> {
  errorEl.textContent = "";
  const tokenNo = Number(field("tokenNo").value);
  const name = field("name").value.trim();
  if (!tokenNo || !name) {
    errorEl.textContent = "Token and name are needed. Say them again or type them.";
    return null;
  }
  try {
    let patientId = chosenPatient?.id;
    if (!patientId) {
      const phone = field("phone").value.replace(/\D/g, "");
      const abha = field("abha").value.replace(/\D/g, "");
      const p = await api<Patient>("POST", "/patients", {
        name,
        ageYears: Number(field("ageYears").value) || null,
        sex: ((form.elements.namedItem("sex") as HTMLSelectElement).value || null) as "M" | "F" | "O" | null,
        phone: phone.length === 10 ? phone : null,
        abhaNumber: abha.length === 14 ? abha : null,
        preferredLanguage: langSelect.value,
      });
      patientId = p.id;
    }
    const v = await api<Visit>("POST", "/visits", { patientId, tokenNo });
    dialog.close();
    toast(`Token ${tokenNo} · ${name} added to the queue.`);
    await load();
    if (startNow) location.href = `/consult/?visit=${v.id}`;
    return v;
  } catch (err) {
    errorEl.textContent =
      err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not add the patient. Try again.";
    return null;
  }
}

let tourRunning = false;

async function startTour(): Promise<void> {
  if (tourRunning) return; // a double-click must not run two tours (BUG-018)
  tourRunning = true;
  tourBtn.disabled = true;
  let coach: ReturnType<typeof createCoach> | null = null;
  try {
    // The server picks the demo patient and a free token; it never deletes a visit (BUG-064, BUG-015).
    const tour = await api<TourStart>("POST", "/demo/tour");
    setTour(true);
    coach = createCoach(() => location.reload());
    await load();
    coach.step(
      1,
      "A busy OPD: patients waiting with tokens. Every minute saved per patient means more patients seen before the OPD closes.",
      "Everything that follows is driven by voice.",
    );
    await wait(4500);
    await coach.gate();
    coach.step(
      2,
      "Ramesh arrives. The doctor adds him by voice — Dictora fills the form and finds his old record by phone number.",
      "Doctor dictates with Wispr Flow into the Quick-add box.",
    );
    openAdd();
    coach.front();
    await wait(800);
    // Resolves only after quick-add and the record lookup have finished (BUG-014).
    await quick.type(DEMO.quickAdd, "scripted", 28);
    await wait(1200);
    await coach.gate();
    // Always the demo patient with the penicillin allergy, however the lookup went (BUG-015).
    const card = [...lookupEl.querySelectorAll<HTMLElement>(".match-card")].find((c) =>
      c.textContent?.includes(tour.patient.mrn),
    );
    usePatient(tour.patient, card);
    field("tokenNo").value = String(tour.tokenNo);
    const v = await addToQueue(false);
    if (!v) throw new Error(errorEl.textContent || "the tour patient was not added.", { cause: "tour" });
    await api("POST", `/visits/${v.id}/start`);
    handOffTour(v.id);
    location.href = `/consult/?visit=${v.id}`;
  } catch (err) {
    setTour(false);
    coach?.remove();
    tourRunning = false;
    tourBtn.disabled = false;
    const reason =
      err instanceof ApiErr
        ? `${err.message} ${err.hint}`
        : err instanceof Error && err.cause === "tour"
          ? err.message
          : "try again.";
    toast(`The tour stopped: ${reason}`, { tone: "warn" });
  }
}
