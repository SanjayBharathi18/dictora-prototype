import "../styles/consult.css";
import QRCode from "qrcode";
import { initShell } from "../lib/shell.ts";
import { AI_TIMEOUT_MS, api, ApiErr } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { shareLink } from "../lib/share-link.ts";
import { $, param } from "../lib/dom.ts";
import { toast } from "../lib/toast.ts";
import { canSpeak, speak, stopSpeaking } from "../voice/speak.ts";
import { createStore } from "./store.ts";
import { adjacentStage, stepTo, type Stage } from "./stages.ts";
import { initialState, keepWrittenUp, openVisit, restoreTranscript } from "./load.ts";
import { createAudit } from "./audit.ts";
import { createEdits } from "./edits.ts";
import { createSafety } from "./safety.ts";
import { createLastVisit } from "./last-visit.ts";
import { createFiling } from "./filing.ts";
import { createConversation } from "./conversation.ts";
import { createConsent } from "./consent.ts";
import { createReadBack } from "./readback.ts";
import { createConfirm } from "./confirm.ts";
import { createAddedLog, TAB_SECTIONS } from "./last-added.ts";
import type { Handlers } from "./handlers.ts";
import { createDictationBoxes, isDictationStage } from "./dictation.ts";
import { createDock } from "./dock.ts";
import { createRenderer } from "./render.ts";
import { createVoice } from "./voice.ts";
import type { CommandIntent } from "../../shared/parse/commands.ts";
import { normalizeMobile, sendLink, shareMessage } from "../../shared/clinical/share-message.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { Patient, LangCode } from "../../shared/schemas/api.ts";

const cfg = await boot(() => initShell("consult"));
const visitId = param("visit");
if (!visitId) {
  location.href = "/";
  throw new Error("no visit");
}

const loaded = await openVisit(visitId);

/**
 * The language this patient speaks drives consent, speech and instructions. Opening a visit never
 * rewrites it: the header picker follows the patient instead (BUG-043). The app UI stays English.
 */
let patientLangCode: LangCode = loaded.patient.preferredLanguage;
const patientLang = (): LangCode => patientLangCode;
const picker = document.getElementById("patient-lang") as HTMLSelectElement | null;
if (picker) picker.value = patientLang();

const store = createStore(initialState(loaded, await restoreTranscript(visitId, loaded.note)), {
  notice: (m) => toast(m, { tone: "warn" }),
});
const audit = createAudit(store);
/** Filing order, so "Dictora delete last" removes the newest item on the current tab (BUG-035). */
const addedLog = createAddedLog();
const edits = createEdits({ store, audit });
const safety = createSafety({ store, audit, edits });

const boxes = createDictationBoxes({
  talk: (t, src) => conversation.onText(t, src),
  dictate: (stage, t, src) => filing.dictate(stage, t, src),
});
const dock = createDock({ onToggle: () => void micToggle(), lang: patientLang });
const voice = createVoice({
  cfg,
  store,
  dock,
  boxes,
  patientLang,
  command: (cmd) => void runCommand(cmd),
  heard: (seg, confidence) => conversation.add(seg, confidence),
  writeUp: () => void conversation.writeUp(),
  needConsent: () => needConsent(),
});
const lastVisit = createLastVisit({ store, edits, addedLog, voice, goto });
const filing = createFiling({
  cfg,
  store,
  dock,
  voice,
  edits,
  addedLog,
  command: runCommand,
  needConsent,
});
const conversation = createConversation({
  cfg,
  store,
  boxes,
  patientLang,
  command: runCommand,
  needConsent,
  structure: filing.structure,
});
const consent = createConsent({ cfg, store, dock, voice, patientLang, goto });
const readBack = createReadBack({
  cfg,
  store,
  dock,
  voice,
  audit,
  edits,
  goto,
  structure: filing.structure,
});
const confirm = createConfirm({ cfg, store, voice, readBack, goto, loadDone });

let qrDataUrl: string | null = null;

const handlers: Handlers = {
  goto: (s) => goto(s),
  consent: (given, method) => consent.answer(given, method),
  askConsent: () => void consent.ask(),
  deleteItem: (section, id) => edits.deleteItem(section, id),
  startEdit: (id, field) => store.ui({ editing: field ? { id, field } : null }),
  editRx: (id, field, value) => edits.editRx(id, field, value),
  editDiagnosis: (id, value) => edits.editDiagnosis(id, value),
  flagAction: (rxId, flag, option) => void safety.flagAction(rxId, flag, option),
  addAllergy: (a) => void safety.addAllergy(a),
  setSpeaker: (sp) => store.set({ speaker: sp }),
  processTalk: () => void conversation.writeUp(),
  readBack: () => void readBack.run(),
  answer: (a) => readBack.answer(a),
  skipReadBack: () => readBack.skip(),
  confirm: () => void confirm(),
  play: (lang) => void playInstructions(lang).catch(() => undefined), // the card shows the error
  retryInstructions: (lang) => void loadInstructions(lang).catch(() => undefined),
  print: (doc) => openPrint(doc),
  nextPatient: () => (location.href = "/"),
  lastVisit: () => void lastVisit.read(),
  repeatRx: () => lastVisit.repeatRx(),
  send: (channel, phone) => void sendToPatient(channel, phone),
};

const render = createRenderer({ boxes, dock, handlers, qr: () => qrDataUrl });

$("#talk-process").addEventListener("click", () => void conversation.writeUp());
store.subscribe(render);
keepWrittenUp(store, visitId);
render(store.get());
document.getElementById("consult")?.setAttribute("aria-busy", "false");
goto(store.get().stage);
if (store.get().locked) void loadDone().catch(() => undefined);

document.addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]")) return; // a dialog has the keyboard (BUG-059)
  if (e.key === "F2") {
    e.preventDefault();
    void micToggle();
  } else if (e.altKey && e.key === "ArrowRight") {
    e.preventDefault();
    void runCommand({ intent: "next" });
  } else if (e.altKey && e.key === "ArrowLeft") {
    e.preventDefault();
    void runCommand({ intent: "back" });
  } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    void confirm();
  } else if (
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === "z" &&
    !(e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement)
  ) {
    e.preventDefault();
    edits.undo();
  } else if (e.key === "Escape") {
    // Esc stops everything: the consent question, the read-back (not just its sentence), the mic
    // and all speech (BUG-031).
    consent.cancel();
    readBack.cancel();
    voice.stopMic();
    stopSpeaking();
  } else if (e.key === "Shift" && store.get().stage === "talk" && voice.micOpen()) {
    store.set({ speaker: "patient" });
  }
});
document.addEventListener("keyup", (e) => {
  if (e.key === "Shift" && store.get().stage === "talk" && voice.micOpen()) store.set({ speaker: "unknown" });
});

// Changing the picker inside a consult is the doctor's choice for this patient: save it.
window.addEventListener("patientlang", (e) => {
  const s = store.get();
  const lang = (e as CustomEvent<LangCode>).detail;
  if (s.locked || lang === patientLangCode) {
    if (picker) picker.value = patientLang();
    return;
  }
  if (voice.micOpen()) voice.stopMic();
  api<Patient>("PATCH", `/patients/${s.patient.id}`, { preferredLanguage: lang })
    .then((patient) => {
      patientLangCode = patient.preferredLanguage;
      store.set({ patient });
      voice.idleDock();
      toast(
        `${patient.name.split(" ")[0]} speaks ${languageName(patientLangCode)} now. The app stays in English.`,
      );
    })
    .catch(() => {
      if (picker) picker.value = patientLang();
      toast("Could not change the patient's language. Try again.", { tone: "danger" });
    });
});

function goto(target: Stage): void {
  const s = store.get();
  const { stage, endsReadBack } = stepTo(target, { locked: s.locked, consent: s.visit.consent });
  if (endsReadBack) readBack.cancel();
  // Leaving a tab ends what was listening there, so the dock never says idle over an open mic (BUG-051).
  if (stage !== "consent") consent.cancel();
  if (voice.micOpen()) voice.stopMic();
  store.set({ stage, ui: { ...s.ui, editing: null } });
  if (!(readBack.active() && stage === "review"))
    dock.setState(
      s.visit.consent?.given === false && stage === "talk" ? "blocked" : "idle",
      dock.label(stage),
      "",
    );
  if (isDictationStage(stage)) setTimeout(() => boxes[stage].focus(), 50);
}

async function micToggle(): Promise<void> {
  const s = store.get();
  if (voice.micOpen()) {
    voice.stopMic();
    return;
  }
  if (s.locked) return;
  if (!voice.micUsable()) return;
  stopSpeaking();
  // During the read-back the mic button stops it, as Esc does, instead of opening a second mic
  // while the read-back waits for its answer (BUG-031).
  if (readBack.active()) return readBack.cancel();
  // While the consent question is playing or listening, the mic button cancels it (BUG-017).
  if (s.stage === "consent") return consent.asking() ? consent.cancel() : consent.ask();
  if (s.stage === "done") return;
  if (s.stage === "talk" && !s.visit.consent?.given) {
    toast("Consent first. Ask the patient on the Consent step.", { tone: "warn" });
    goto("consent");
    return;
  }
  await voice.startMic(s.stage);
}

async function runCommand(cmd: CommandIntent): Promise<void> {
  const s = store.get();
  audit("command", { intent: cmd.intent });
  switch (cmd.intent) {
    case "next": {
      const next = adjacentStage(s.stage, 1); // the tab the doctor was on, before the write-up
      if (s.stage === "talk" && s.segments.length > s.processedSegments) await conversation.writeUp();
      if (next) goto(next);
      break;
    }
    case "back": {
      const back = adjacentStage(s.stage, -1);
      if (back) goto(back);
      break;
    }
    case "go":
      goto(cmd.stage);
      break;
    case "stop":
      voice.stopMic();
      break;
    case "listen":
      if (!voice.micOpen()) await micToggle();
      break;
    case "delete_last": {
      if (!edits.editable()) break;
      const target = addedLog.lastIn(TAB_SECTIONS[s.stage] ?? [], s.note);
      if (target) edits.deleteItem(target.section, target.id);
      else toast("Nothing to delete on this tab.");
      break;
    }
    case "delete_row": {
      if (!edits.editable()) break;
      const rx = s.note.plan.rx[cmd.row - 1];
      if (rx) edits.deleteItem("rx", rx.id);
      else toast(`There is no medicine ${cmd.row}.`);
      break;
    }
    case "read_back":
      if (!edits.editable()) break;
      if (s.stage !== "review") goto("review");
      await readBack.run();
      break;
    case "confirm":
      await confirm();
      break;
    case "last_visit":
      await lastVisit.read();
      break;
    case "repeat_rx":
      if (edits.editable()) lastVisit.repeatRx();
      break;
    case "allergies": {
      const a = s.patient.allergies;
      const text = a.length ? `Allergies on file: ${a.join(", ")}.` : "No allergies recorded.";
      toast(text, { tone: a.length ? "danger" : "info" });
      await voice.speakOut(text, "en-IN");
      break;
    }
    case "print":
      if (s.locked) openPrint("rx");
      else toast("Confirm the consultation first, then print.");
      break;
    case "play_patient":
      if (s.locked) await playInstructions(s.patient.preferredLanguage);
      else toast("Confirm first — then the instructions are spoken to the patient.");
      break;
    case "send":
      if (s.locked) goto("done");
      else toast("Confirm the prescription first, then send it.");
      break;
    case "start_next":
      location.href = "/";
      break;
    case "yes":
    case "no":
      // Only an answer to the row being read back counts; a stray "ok" elsewhere confirms nothing.
      if (readBack.active() && s.stage === "review") readBack.answer(cmd.intent);
      break;
    case "repeat":
      if (s.ui.readText) await voice.speakOut(s.ui.readText, "en-IN");
      break;
  }
}

/** Patient consent is missing for a conversation step: say so and open the Consent tab (BUG-003). */
function needConsent(): void {
  toast("Consent first. Ask the patient on the Consent tab before recording the conversation.", {
    tone: "warn",
  });
  goto("consent");
}

async function loadDone(): Promise<void> {
  const s = store.get();
  const shareUrl = s.ui.shareUrl ?? (s.visit.shareCode ? shareLink(cfg, s.visit.shareCode) : null);
  if (shareUrl) {
    store.ui({ shareUrl });
    qrDataUrl = await QRCode.toDataURL(shareUrl, {
      margin: 1,
      width: 264,
      color: { dark: "#0f1e2a", light: "#ffffff" },
    });
  }
  // A failure shows in the instructions card with a Retry button; the message still goes out without it.
  await loadInstructions(s.patient.preferredLanguage).catch(() => undefined);
  refreshMessage();
}

function refreshMessage(): void {
  const s = store.get();
  store.ui({
    message: shareMessage({
      note: s.note,
      patientName: s.patient.name,
      clinic: cfg.clinic.name,
      doctor: cfg.doctor.name,
      date: new Date(s.visit.confirmedAt ?? Date.now()).toLocaleDateString("en-IN"),
      instructions: s.ui.instructions?.text ?? null,
      shareUrl: s.ui.shareUrl,
    }),
  });
}

async function sendToPatient(channel: "whatsapp" | "sms" | "copy", phoneRaw: string): Promise<void> {
  const s = store.get();
  if (!s.ui.message) refreshMessage();
  const msg = store.get().ui.message ?? "";
  const sent = () => audit("send_rx", { channel });
  // Never throws: on a plain-http network address there is no clipboard at all.
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg);
      return true;
    } catch {
      return false;
    }
  };
  if (channel === "copy") {
    if (await copy()) {
      sent(); // a copied message is a sent one too (BUG-053)
      store.ui({ sent: "Message copied — paste it into any chat app." });
    } else {
      toast("Could not copy. Select the message preview and copy it.", { tone: "warn" });
    }
    return;
  }
  const phone = normalizeMobile(phoneRaw);
  if (!phone) {
    toast("Enter the patient's 10-digit mobile number.", { tone: "warn" });
    document.getElementById("send-phone")?.focus();
    return;
  }
  if (phone !== s.patient.phone) {
    void api<Patient>("PATCH", `/patients/${s.patient.id}`, { phone })
      .then((patient) => store.set({ patient }))
      .catch(() => undefined);
  }
  sent();
  // Copied first, while this tab has focus: WhatsApp can open a chat without a long message, and
  // a computer may have no SMS app, so the doctor can paste it instead (BUG-054).
  const copied = await copy();
  const ios =
    /iP(?:hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const link = sendLink(channel, phone, msg, ios);
  if (channel === "whatsapp") {
    window.open(link, "_blank", "noopener");
    store.ui({
      sent: `WhatsApp opened for +91 ${phone} with the prescription — tap Send there.${copied ? " If the message is missing or cut short, paste it: it is copied." : ""}`,
    });
  } else {
    location.href = link;
    store.ui({
      sent: copied
        ? `SMS app asked to open for +91 ${phone}. If nothing opened, paste the copied message into any app.`
        : `SMS app asked to open for +91 ${phone} with the prescription.`,
    });
  }
}

async function loadInstructions(lang: string): Promise<string> {
  const s = store.get();
  store.ui({ instructionsError: null });
  try {
    const r = await api<{ text: string }>(
      "POST",
      "/ai/instructions",
      { visitId: s.visit.id, language: lang },
      { timeoutMs: AI_TIMEOUT_MS },
    );
    store.ui({ instructions: { lang, text: r.text } });
    if (store.get().locked) refreshMessage();
    return r.text;
  } catch (err) {
    store.ui({
      instructionsError:
        err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not load the patient instructions.",
    });
    throw err;
  }
}

async function playInstructions(lang: string): Promise<void> {
  const s = store.get();
  const text = s.ui.instructions?.lang === lang ? s.ui.instructions.text : await loadInstructions(lang);
  audit("play_patient", { lang });
  if (!(await canSpeak(lang))) {
    toast(
      `No ${languageName(lang)} voice on this device — show the text to the patient, or use the take-home QR on their phone.`,
      { tone: "warn", ms: 7000 },
    );
    return;
  }
  const r = await speak(text, lang, { rate: 0.9 });
  if (r.blocked)
    toast("The browser blocked sound on this page — click anywhere on it once, then try again.", {
      tone: "warn",
      ms: 7000,
    });
}

function openPrint(doc: string): void {
  audit("print", { doc });
  window.open(`/print/?visit=${store.get().visit.id}&doc=${doc}`, "_blank", "noopener");
}
