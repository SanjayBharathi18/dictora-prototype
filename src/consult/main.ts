import "../styles/consult.css";
import QRCode from "qrcode";
import { initShell } from "../lib/shell.ts";
import { AI_TIMEOUT_MS, api, ApiErr } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { shareLink } from "../lib/share-link.ts";
import { $, param } from "../lib/dom.ts";
import { toast } from "../lib/toast.ts";
import { listenOnce, speechRecognitionAvailable } from "../voice/webspeech.ts";
import { canSpeak, speak, stopSpeaking } from "../voice/speak.ts";
import { listenOnceCloud } from "../voice/cloud.ts";
import { earcon } from "../voice/earcons.ts";
import { createStore } from "./store.ts";
import { adjacentStage, stepTo, type Stage } from "./stages.ts";
import { initialState, keepWrittenUp, openVisit, restoreTranscript } from "./load.ts";
import { createAudit } from "./audit.ts";
import { createEdits } from "./edits.ts";
import { createSafety } from "./safety.ts";
import { createLastVisit } from "./last-visit.ts";
import { createFiling } from "./filing.ts";
import { createConversation } from "./conversation.ts";
import { createAddedLog, TAB_SECTIONS } from "./last-added.ts";
import type { Handlers } from "./handlers.ts";
import { createDictationBoxes, isDictationStage } from "./dictation.ts";
import { createDock } from "./dock.ts";
import { createRenderer } from "./render.ts";
import { createVoice } from "./voice.ts";
import { parseYesNo, type CommandIntent } from "../../shared/parse/commands.ts";
import { normalizeMobile, sendLink, shareMessage } from "../../shared/clinical/share-message.ts";
import { readBackText, rxDisplayName } from "../../shared/clinical/readback.ts";
import { blockingIssues } from "../../shared/clinical/gates.ts";
import { CONSENT_TEXT, languageName } from "../../shared/i18n/languages.ts";
import type { Patient, Visit, LangCode } from "../../shared/schemas/api.ts";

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

let pendingAnswer: ((a: "yes" | "no") => void) | null = null;
let readingBack = false;
let qrDataUrl: string | null = null;
/** The read-back in progress; leaving the Prescription tab cancels it (BUG-038). */
let readBackAbort: AbortController | null = null;

const handlers: Handlers = {
  goto: (s) => goto(s),
  consent: (given, method) => {
    cancelConsent(); // a tap wins over the listener, so consent is saved once
    void saveConsent(given, method, null);
  },
  askConsent: () => void askConsent(),
  deleteItem: (section, id) => edits.deleteItem(section, id),
  startEdit: (id, field) => store.ui({ editing: field ? { id, field } : null }),
  editRx: (id, field, value) => edits.editRx(id, field, value),
  editDiagnosis: (id, value) => edits.editDiagnosis(id, value),
  flagAction: (rxId, flag, option) => void safety.flagAction(rxId, flag, option),
  addAllergy: (a) => void safety.addAllergy(a),
  setSpeaker: (sp) => store.set({ speaker: sp }),
  processTalk: () => void conversation.writeUp(),
  readBack: () => void runReadBack(),
  answer: (a) => pendingAnswer?.(a),
  skipReadBack: () => skipReadBack(),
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
    cancelConsent();
    cancelReadBack();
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
  if (endsReadBack) cancelReadBack();
  // Leaving a tab ends what was listening there, so the dock never says idle over an open mic (BUG-051).
  if (stage !== "consent") cancelConsent();
  if (voice.micOpen()) voice.stopMic();
  store.set({ stage, ui: { ...s.ui, editing: null } });
  if (!(readingBack && stage === "review"))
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
  if (readingBack) return cancelReadBack();
  // While the consent question is playing or listening, the mic button cancels it (BUG-017).
  if (s.stage === "consent") return consentAsk ? cancelConsent() : askConsent();
  if (s.stage === "done") return;
  if (s.stage === "talk" && !s.visit.consent?.given) {
    toast("Consent first. Ask the patient on the Consent step.", { tone: "warn" });
    goto("consent");
    return;
  }
  await voice.startMic(s.stage);
}

function cancelReadBack(): void {
  if (!readBackAbort) return;
  readBackAbort.abort();
  stopSpeaking();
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
      await runReadBack();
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
      if (readingBack && s.stage === "review") pendingAnswer?.(cmd.intent);
      break;
    case "repeat":
      if (s.ui.readText) await voice.speakOut(s.ui.readText, "en-IN");
      break;
  }
}

/** The consent question in progress, if any: only one at a time (BUG-017). */
let consentAsk: AbortController | null = null;
let consentSaving = false;

function cancelConsent(): void {
  if (!consentAsk) return;
  consentAsk.abort();
  stopSpeaking();
}

async function askConsent(): Promise<void> {
  if (consentAsk || consentSaving) return;
  const ask = new AbortController();
  consentAsk = ask;
  store.ui({ busy: "consent" });
  try {
    await askConsentOnce(ask.signal);
  } catch (err) {
    toast(err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not save the consent. Try again.", {
      tone: "danger",
    });
  } finally {
    consentAsk = null;
    store.ui({ busy: null });
    voice.idleDock();
  }
}

async function askConsentOnce(signal: AbortSignal): Promise<void> {
  const lang = patientLang();
  const said = await voice.speakOut(CONSENT_TEXT[lang], lang);
  if (signal.aborted) return;
  if (!said.spoken && !said.stopped)
    toast(
      said.blocked
        ? "The browser blocked sound on this page — read the consent text to the patient."
        : `No ${languageName(lang)} voice installed — read the consent text to the patient.`,
      { tone: "warn" },
    );
  let heard: string | null = null;
  let heardEnglish: string | null = null;
  let micFailed = false;
  const onMicError = (err: unknown) => {
    micFailed = true;
    voice.showMicProblem(err);
  };
  if (cfg.sttProvider === "cloud") {
    dock.setState("listening", "Listening for the patient's answer…", "Yes / no in their language");
    earcon.start();
    const t = await listenOnceCloud(lang, 7000, {
      onLevel: (v) => dock.setLevel(v),
      onStatus: dock.setSub,
      signal,
      onError: voice.onListenError,
      onMicError,
    });
    earcon.stop();
    if (t) {
      voice.cloudAnswered();
      heard = t.text || t.english;
      heardEnglish = t.english;
    }
  } else if (speechRecognitionAvailable()) {
    dock.setState("listening", "Listening for the patient's answer…", "Haan / yes · Nahi / no");
    earcon.start();
    heard = await listenOnce(lang, 6000, (t) => dock.setSub(`“${t}”`), signal, onMicError);
    earcon.stop();
  }
  if (micFailed) return; // the toast said why; "no answer heard" would mislead
  dock.setState("idle", dock.label("consent"), "");
  if (signal.aborted) return; // cancelled, or the doctor tapped an answer meanwhile
  const yn = heard ? ((heardEnglish ? parseYesNo(heardEnglish) : null) ?? parseYesNo(heard)) : null;
  if (yn === "yes") await saveConsent(true, "voice", heard);
  else if (yn === "no") await saveConsent(false, "voice", heard);
  else
    toast(
      heard
        ? `Heard “${heard}” — not a clear yes/no. Ask again or tap.`
        : "No answer heard. Ask again or tap “Patient agreed”.",
      { tone: "warn" },
    );
}

async function saveConsent(
  given: boolean,
  method: "voice" | "tap",
  transcript: string | null,
): Promise<void> {
  if (consentSaving) return;
  consentSaving = true;
  const s = store.get();
  let visit: Visit;
  try {
    visit = await api<Visit>("POST", `/visits/${s.visit.id}/consent`, {
      given,
      method,
      language: patientLang(),
      transcript,
    });
  } catch (err) {
    if (method === "voice") throw err; // askConsent shows it
    toast(err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not save the consent. Try again.", {
      tone: "danger",
    });
    return;
  } finally {
    consentSaving = false;
  }
  store.set({ visit });
  // Move on after a beat, unless the doctor has already gone to another step (BUG-056).
  const moveOn = (to: Stage) =>
    setTimeout(() => {
      if (store.get().stage === "consent") goto(to);
    }, 900);
  if (given) {
    earcon.done();
    moveOn("talk");
  } else {
    toast("Recording is off for this patient. You can still dictate your own notes.", { tone: "warn" });
    moveOn("diagnose");
  }
}

/** Patient consent is missing for a conversation step: say so and open the Consent tab (BUG-003). */
function needConsent(): void {
  toast("Consent first. Ask the patient on the Consent tab before recording the conversation.", {
    tone: "warn",
  });
  goto("consent");
}

function skipReadBack(): void {
  edits.mutate((n) => {
    n.readBackSkipped = true;
    for (const r of n.plan.rx) if (r.readBack === "pending") r.readBack = "skipped";
  });
  audit("readback_skip");
  toast("Read-back skipped — this is recorded in the audit log.", { tone: "warn" });
}

function waitAnswer(timeoutMs: number, signal: AbortSignal): Promise<"yes" | "no" | null> {
  return new Promise((resolve) => {
    let done = false;
    const listening = new AbortController();
    const finish = (a: "yes" | "no" | null) => {
      if (done) return;
      done = true;
      pendingAnswer = null;
      listening.abort(); // a tap answer closes the mic before the next row is read (BUG-032)
      signal.removeEventListener("abort", cancel);
      resolve(a);
    };
    const cancel = () => finish(null);
    if (signal.aborted) return finish(null);
    signal.addEventListener("abort", cancel, { once: true });
    pendingAnswer = (a) => finish(a);
    if (cfg.sttProvider === "cloud" || speechRecognitionAvailable()) {
      dock.setState("listening", "Say yes / haan — or no", "Or tap ✓ / Change");
      earcon.start();
      void voice.hear("en-IN", timeoutMs, "dictation", listening.signal).then((t) => {
        earcon.stop();
        dock.setState("idle", dock.label("review"), done ? "" : "Tap ✓ Correct or Change");
        const yn = t ? parseYesNo(t) : null;
        if (yn === "yes" || yn === "no") finish(yn);
      });
    }
  });
}

async function runReadBack(): Promise<void> {
  if (readingBack) return;
  readingBack = true;
  voice.stopMic();
  const abort = new AbortController();
  readBackAbort = abort;
  const signal = abort.signal;
  try {
    for (let guard = 0; guard < 12 && !signal.aborted; guard++) {
      const s = store.get();
      const idx = s.note.plan.rx.findIndex((r) => r.readBack !== "confirmed");
      if (idx < 0) break;
      const rx = s.note.plan.rx[idx]!;
      const text = readBackText(rx, idx);
      store.ui({ readingId: rx.id, readText: text });
      document.querySelector(`[data-rx="${rx.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      // A tap on ✓ Correct / Change while the row is read stops the voice and is the answer (BUG-044).
      let tapped: "yes" | "no" | null = null;
      pendingAnswer = (a) => {
        tapped = a;
        stopSpeaking();
      };
      await voice.speakOut(text, "en-IN");
      pendingAnswer = null;
      if (signal.aborted) return;
      if (rx.flags.some((f) => f.kind === "allergy")) {
        toast(`${rxDisplayName(rx)}: allergy warning — remove it or override.`, { tone: "danger" });
        goto("review");
        return;
      }
      if (rx.flags.some((f) => f.kind === "missing_field")) {
        const flag = rx.flags.find((f) => f.kind === "missing_field")!;
        dock.setState("listening", `Say the ${flag.field} for ${rxDisplayName(rx)}`, "");
        let said: string | null = null;
        if (cfg.sttProvider === "cloud" || speechRecognitionAvailable()) {
          earcon.start();
          said = await voice.hear("en-IN", 7000, "dictation", signal);
          earcon.stop();
        }
        dock.setState("idle", dock.label("review"), "");
        if (signal.aborted) return;
        if (said) {
          await filing.structure("plan", `${rx.generic ?? rx.drugSpoken} ${said}`, "webspeech");
          continue;
        }
        store.ui({
          editing: { id: rx.id, field: flag.field === "frequency" ? "pattern" : (flag.field ?? "dose") },
        });
        goto("review");
        toast(`Add the ${flag.field} for ${rxDisplayName(rx)} (type or dictate), then read back again.`, {
          tone: "warn",
        });
        return;
      }
      const ans = tapped ?? (await waitAnswer(5000, signal));
      if (signal.aborted) return;
      if (ans === "yes") {
        edits.mutate((n) => {
          const r = n.plan.rx.find((x) => x.id === rx.id);
          if (r) r.readBack = "confirmed";
        });
        audit("readback_yes");
      } else if (ans === "no") {
        audit("readback_no");
        goto("review");
        store.ui({ editing: { id: rx.id, field: "dose" } });
        toast(`Correct ${rxDisplayName(rx)} — click a cell or dictate “${rx.generic ?? rx.drugSpoken} …”.`);
        return;
      } else {
        return;
      }
    }
    store.ui({ readingId: null, readText: null });
    if (store.get().note.plan.rx.length && !signal.aborted)
      await voice.speakOut("All medicines confirmed. Say confirm to finish.", "en-IN");
  } finally {
    if (readBackAbort === abort) readBackAbort = null;
    readingBack = false;
    pendingAnswer = null;
    store.ui({ readingId: null, readText: null });
  }
}

/** Resolves true only once the visit is confirmed and locked (BUG-014). */
async function confirm(): Promise<boolean> {
  const s = store.get();
  if (s.locked) return true;
  if (s.stage !== "review") goto("review");
  const blocking = blockingIssues(store.get().note);
  if (blocking.length) {
    const onlyReadBack = blocking.every((b) => b.kind === "readback_pending");
    if (blocking.some((b) => b.kind === "empty_note")) {
      toast("Nothing to confirm yet. Dictate the diagnosis, the plan or the medicines first.", {
        tone: "warn",
      });
      return false;
    }
    if (onlyReadBack) {
      await runReadBack();
      if (blockingIssues(store.get().note).length) return false;
    } else {
      toast(`${blocking.length} item(s) need your check before confirming.`, { tone: "warn" });
      await voice.speakOut(`${blocking.length} items need your check before confirming.`, "en-IN");
      return false;
    }
  }
  // A note changed in another tab since this doctor last looked is never confirmed unseen (BUG-091).
  const changedElsewhere = () =>
    toast("The note was changed in another tab. Check the latest version, then confirm again.", {
      tone: "warn",
      ms: 8000,
    });
  let res: { visit: Visit; shareCode: string; shareUrl: string };
  try {
    // Saving the last edits can pull in the other tab's changes: show them first.
    if (await store.saveNow()) {
      changedElsewhere();
      return false;
    }
    const version = store.get().version;
    res = await api<{ visit: Visit; shareCode: string; shareUrl: string }>(
      "POST",
      `/visits/${s.visit.id}/confirm`,
      { version },
      { headers: { "idempotency-key": `confirm-${s.visit.id}-${version}` } },
    );
  } catch (err) {
    if (err instanceof ApiErr && err.code === "blocked") {
      toast(`${err.message} ${err.hint}`, { tone: "warn" });
    } else if (err instanceof ApiErr && err.code === "version_conflict") {
      await store.refresh().catch(() => undefined);
      changedElsewhere();
    } else
      toast(err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not confirm. Try again.", {
        tone: "danger",
      });
    return false;
  }
  store.set({ visit: res.visit, locked: true });
  store.ui({ shareUrl: shareLink(cfg, res.shareCode) });
  earcon.done();
  goto("done");
  // The visit is confirmed from here on: a failed instructions load must not say otherwise (BUG-050).
  await loadDone().catch(() => undefined);
  return true;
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
