import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/consult.css";
import { initShell } from "../lib/shell.ts";
import { boot } from "../lib/boot.ts";
import { param } from "../lib/dom.ts";
import { toast } from "../lib/toast.ts";
import type { CommandIntent } from "../../shared/parse/commands.ts";
import { createAudit } from "./audit.ts";
import { createCommands } from "./commands.ts";
import { createConfirm } from "./confirm.ts";
import { createConsent } from "./consent.ts";
import { createConversation } from "./conversation.ts";
import { createDictationBoxes } from "./dictation.ts";
import { createDock } from "./dock.ts";
import { createEdits } from "./edits.ts";
import { createFiling } from "./filing.ts";
import type { Handlers } from "./handlers.ts";
import { createPatientLanguage } from "./language.ts";
import { createAddedLog } from "./last-added.ts";
import { createLastVisit } from "./last-visit.ts";
import { initialState, keepWrittenUp, openVisit, restoreTranscript } from "./load.ts";
import { createNavigation } from "./navigation.ts";
import { createReadBack } from "./readback.ts";
import { createRenderer } from "./render.ts";
import { createSafety } from "./safety.ts";
import { createSend } from "./send.ts";
import { bindShortcuts } from "./shortcuts.ts";
import type { Stage } from "./stages.ts";
import { createStore } from "./store.ts";
import { createVoice } from "./voice.ts";

/*
 * The consult page: the doctor's OPD voice scribe for one visit. This file only wires the modules
 * together (code rule 1); each module's header says what it owns.
 */

const cfg = await boot(() => initShell("consult"));
const visitId = param("visit");
if (!visitId) {
  location.href = "/doctor/";
  throw new Error("no visit");
}

const loaded = await openVisit(visitId);
const language = createPatientLanguage(loaded.patient.preferredLanguage);
const patientLang = language.get;
const store = createStore(initialState(loaded, await restoreTranscript(visitId, loaded.note)), {
  notice: (m) => toast(m, { tone: "warn" }),
});

// The modules call one another in a ring: a command opens a step, opening a step ends the read-back,
// the read-back files what it hears. These forward to modules made further down; none is called
// before every module exists.
const goto = (stage: Stage): void => nav.goto(stage);
const needConsent = (): void => nav.needConsent();
const runCommand = (cmd: CommandIntent): Promise<void> => commands.run(cmd);

const audit = createAudit(store);
/** Filing order, so "Dictora delete last" removes the newest item on the current tab. */
const addedLog = createAddedLog();
const edits = createEdits({ store, audit });
const safety = createSafety({ store, audit, edits });

const boxes = createDictationBoxes({
  talk: (t, src) => conversation.onText(t, src),
  dictate: (stage, t, src) => filing.dictate(stage, t, src),
});
const dock = createDock({
  onToggle: () => void commands.micToggle(),
  locked: () => store.get().locked,
  declined: () => store.get().visit.consent?.given === false,
});
const voice = createVoice({
  cfg,
  store,
  dock,
  boxes,
  patientLang,
  command: (cmd) => void runCommand(cmd),
  heard: (seg, confidence) => conversation.add(seg, confidence),
  writeUp: () => void conversation.writeUp(),
  needConsent,
});
const filing = createFiling({ cfg, store, dock, voice, edits, addedLog, command: runCommand, needConsent });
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
const nav = createNavigation({ store, dock, boxes, voice, readBack, consent });
const lastVisit = createLastVisit({ store, edits, addedLog, voice, goto });
const send = createSend({ cfg, store, audit });
const confirm = createConfirm({ cfg, store, voice, readBack, goto, loadDone: send.loadDone });
const commands = createCommands({
  store,
  audit,
  voice,
  goto,
  edits,
  addedLog,
  writeUp: conversation.writeUp,
  consent,
  readBack,
  confirm,
  lastVisit,
  send,
});

const handlers: Handlers = {
  goto,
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
  stopReadBack: () => readBack.cancel(),
  confirm: () => confirm(),
  play: (lang) => void send.playInstructions(lang).catch(() => undefined), // the card shows the error
  retryInstructions: (lang) => void send.loadInstructions(lang).catch(() => undefined),
  print: (doc) => send.print(doc),
  nextPatient: () => (location.href = "/doctor/"),
  lastVisit: () => void lastVisit.read(),
  repeatRx: () => lastVisit.repeatRx(),
  send: (channel, phone) => void send.send(channel, phone),
};
const render = createRenderer({ boxes, dock, handlers, qr: send.qr, doctor: cfg.doctor });

store.subscribe(render);
keepWrittenUp(store, visitId);
render(store.get());
document.getElementById("consult")?.setAttribute("aria-busy", "false");
goto(store.get().stage);
if (store.get().locked) void send.loadDone().catch(() => undefined);

bindShortcuts({
  store,
  voice,
  micToggle: commands.micToggle,
  runCommand,
  confirm,
  undo: edits.undo,
  cancelConsent: consent.cancel,
  cancelReadBack: readBack.cancel,
});
language.listen({ store, voice });
