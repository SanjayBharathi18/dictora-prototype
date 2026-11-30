import "../styles/consult.css";
import QRCode from "qrcode";
import { initShell } from "../lib/shell.ts";
import { api, ApiErr } from "../lib/api.ts";
import { $, h, icon, param, replace } from "../lib/dom.ts";
import { toast } from "../lib/toast.ts";
import { createCoach, tourActive, type Coach } from "../lib/coach.ts";
import { createDictationBox, type DictationBox, type DictationSource } from "../voice/dictation-box.ts";
import { createMicDock } from "../voice/mic-dock.ts";
import {
  createRecognizer,
  listenOnce,
  speechRecognitionAvailable,
  startLevelMeter,
} from "../voice/webspeech.ts";
import { canSpeak, speak, stopSpeaking } from "../voice/speak.ts";
import {
  createChunkRecorder,
  listenOnceCloud,
  transcribe,
  type ChunkRecorder,
  type SttMode,
  type Transcript,
} from "../voice/cloud.ts";
import { getPatientLang } from "../lib/prefs.ts";
import { earcon } from "../voice/earcons.ts";
import { playWords, wait } from "../voice/scripted.ts";
import { createStore, STAGES, type Segment, type Stage, type State } from "./store.ts";
import {
  renderConsent,
  renderDone,
  renderDx,
  renderExam,
  renderPlan,
  renderRail,
  renderRx,
  renderReadBack,
  renderReview,
  renderTabs,
  renderTalk,
  type Handlers,
} from "./render.ts";
import { parseCommand, parseYesNo, type CommandIntent } from "../../shared/parse/commands.ts";
import { parsePlan } from "../../shared/parse/plan-router.ts";
import { parseFindings } from "../../shared/parse/findings.ts";
import { parseDiagnosis } from "../../shared/parse/diagnosis.ts";
import { splitFindingsAndDiagnosis } from "../../shared/parse/diagnose-split.ts";
import { normalizeMobile, shareMessage } from "../../shared/clinical/share-message.ts";
import { applyPatch, toPatch, type StageResponse } from "../../shared/clinical/stage-patch.ts";
import { readBackText, rxDisplayName } from "../../shared/clinical/readback.ts";
import { blockingIssues } from "../../shared/clinical/gates.ts";
import { normalizeRx } from "../../shared/clinical/enrich.ts";
import { matchDrugName } from "../../shared/clinical/match.ts";
import { frequencyFromPattern, patternFromFrequency } from "../../shared/parse/rx-line.ts";
import { CONSENT_TEXT, languageName } from "../../shared/i18n/languages.ts";
import { DEMO, renderTranscript } from "../../shared/demo/script.ts";
import type { LastVisit, Patient, Visit, LangCode } from "../../shared/schemas/api.ts";
import type { ConsultationNote, Flag, RxItem } from "../../shared/schemas/note.ts";
import type { StageName } from "../../shared/schemas/llm.ts";

const cfg = await initShell("consult");
const visitId = param("visit");
if (!visitId) {
  location.href = "/";
  throw new Error("no visit");
}

type Loaded = {
  visit: Visit;
  patient: Patient;
  lastVisit: LastVisit | null;
  note: ConsultationNote;
  version: number;
  locked: boolean;
};
let loaded = await api<Loaded>("GET", `/visits/${visitId}`);
if (loaded.visit.status === "waiting") {
  loaded = { ...loaded, visit: await api<Visit>("POST", `/visits/${visitId}/start`) };
}

/** The judge tour plays a scripted Hindi consultation, whatever language is picked. */
const touring = tourActive() || param("tour") === "1";
/** Language the patients speak — picked in the header; the app UI stays English. */
const patientLang = (): LangCode => (touring ? "hi-IN" : getPatientLang(cfg.defaultPatientLanguage));

async function syncPatientLanguage(p: Patient): Promise<Patient> {
  if (p.preferredLanguage === patientLang()) return p;
  try {
    return await api<Patient>("PATCH", `/patients/${p.id}`, { preferredLanguage: patientLang() });
  } catch {
    return p;
  }
}
if (!loaded.locked) loaded = { ...loaded, patient: await syncPatientLanguage(loaded.patient) };

const n0 = loaded.note;
const initialStage: Stage = loaded.locked
  ? "done"
  : !loaded.visit.consent
    ? "consent"
    : n0.plan.rx.length || n0.plan.investigations.length || n0.plan.advice.length
      ? "review"
      : n0.diagnosis.length || n0.findings.exam.length
        ? "plan"
        : n0.conversation.length || n0.qa.length
          ? "diagnose"
          : "talk";

const store = createStore({
  cfg,
  ...loaded,
  stage: initialStage,
  segments: [],
  processedSegments: 0,
  speaker: "unknown",
  ui: {
    editing: null,
    readingId: null,
    readText: null,
    blocking: [],
    highlight: new Set(),
    busy: null,
    instructions: null,
    shareUrl: null,
    message: null,
    sent: null,
  },
});

const DICTATION_STAGES = ["diagnose", "plan", "review"] as const;
type DictStage = (typeof DICTATION_STAGES)[number];
/** The Diagnosis tab files one dictation into both findings and diagnosis. */
const STAGE_TO_LLM: Record<DictStage, StageName[]> = {
  diagnose: ["findings", "diagnosis"],
  plan: ["plan"],
  review: ["plan"],
};

const boxes: Record<DictStage | "talk", DictationBox> = {
  talk: createDictationBox({
    id: "talk-box",
    label: "Type or dictate conversation lines",
    placeholder: "Conversation fallback: dictate with Wispr Flow (Hinglish) — or use the mic",
    onSubmit: (t, src) => onTalkText(t, src),
  }),
  diagnose: createDictationBox({
    id: "dx-box",
    label: "Dictate findings and diagnosis",
    placeholder: "Speak: BP 140 by 90, pulse 88, throat congested. Acute pharyngitis. Rule out strep throat.",
    onSubmit: (t, src) => void onDictation("diagnose", t, src),
  }),
  plan: createDictationBox({
    id: "plan-box",
    label: "Dictate the plan",
    placeholder: "Speak: Get CBC and throat swab. Warm saline gargles. Review after 5 days.",
    onSubmit: (t, src) => void onDictation("plan", t, src),
  }),
  review: createDictationBox({
    id: "rx-box",
    label: "Dictate medicines",
    placeholder: "Speak: Paracetamol 650 one tablet twice daily after food for 5 days…",
    onSubmit: (t, src) => void onDictation("review", t, src),
  }),
};
$("#talk-dictation").append(boxes.talk.el);
$("#diagnose-dictation").append(boxes.diagnose.el);
$("#plan-dictation").append(boxes.plan.el);
$("#rx-dictation").append(boxes.review.el);

const dock = createMicDock({ onToggle: () => void micToggle() });
$("#dock-area").append(
  dock.el,
  h(
    "div",
    { class: "dock-help" },
    h("p", { class: "eyebrow" }, "Voice commands"),
    h(
      "ul",
      { class: "plain small" },
      [
        "Dictora next / back",
        "Dictora delete last",
        "Dictora read back",
        "Dictora confirm",
        "Dictora what did we give last time?",
      ].map((c) => h("li", {}, `“${c}”`)),
    ),
    h(
      "p",
      { class: "faint small" },
      h("kbd", {}, "F2"),
      " mic · ",
      h("kbd", {}, "Alt"),
      "+",
      h("kbd", {}, "→"),
      " next · ",
      h("kbd", {}, "Ctrl"),
      "+",
      h("kbd", {}, "Enter"),
      " confirm",
    ),
  ),
);

let recognizer: ReturnType<typeof createRecognizer> | null = null;
let cloudRec: ChunkRecorder | null = null;
let cloudQueue: Promise<void> = Promise.resolve();
let cloudInflight = 0;
let micStage: Stage = "talk";
let lastSttErrorAt = 0;
let stopLevel: (() => void) | null = null;
let silenceTimer: number | undefined;
let dictationFinal = "";
let pendingAnswer: ((a: "yes" | "no") => void) | null = null;
let readingBack = false;
let undoSnapshot: ConsultationNote | null = null;
let qrDataUrl: string | null = null;
let coach: Coach | null = null;

const handlers: Handlers = {
  goto: (s) => goto(s),
  consent: (given, method) => void saveConsent(given, method, null),
  askConsent: () => void askConsent(),
  deleteItem: (section, id) => deleteItem(section, id),
  startEdit: (id, field) => store.ui({ editing: field ? { id, field } : null }),
  editRx: (id, field, value) => editRx(id, field, value),
  editText: (section, id, value) => editText(section, id, value),
  flagAction: (rxId, flag, option) => flagAction(rxId, flag, option),
  addAllergy: (a) => void addAllergy(a),
  setSpeaker: (sp) => store.set({ speaker: sp }),
  processTalk: () => void processTalk(),
  readBack: () => void runReadBack(),
  answer: (a) => pendingAnswer?.(a),
  skipReadBack: () => skipReadBack(),
  confirm: () => void confirm(),
  play: (lang) => void playInstructions(lang),
  print: (doc) => openPrint(doc),
  nextPatient: () => (location.href = "/"),
  lastVisit: () => void readLastVisit(),
  repeatRx: () => repeatLastRx(),
  send: (channel, phone) => void sendToPatient(channel, phone),
};

$("#talk-process").addEventListener("click", () => void processTalk());
store.subscribe(render);
render(store.get());
document.getElementById("consult")?.setAttribute("aria-busy", "false");
goto(initialStage, { silent: true });
if (store.get().locked) void loadDone();

document.addEventListener("keydown", (e) => {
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
    undo();
  } else if (e.key === "Escape") {
    stopMic();
    stopSpeaking();
  } else if (e.key === "Shift" && store.get().stage === "talk" && micOpen()) {
    store.set({ speaker: "patient" });
  }
});
document.addEventListener("keyup", (e) => {
  if (e.key === "Shift" && store.get().stage === "talk" && micOpen()) store.set({ speaker: "unknown" });
});

window.addEventListener("patientlang", () => {
  const s = store.get();
  if (s.locked || touring) return;
  if (micOpen()) stopMic();
  void syncPatientLanguage(s.patient).then((patient) => {
    store.set({ patient });
    dock.setState("idle", micLabel(store.get().stage), "");
    toast(`Patients now speak ${languageName(patient.preferredLanguage)}. The app stays in English.`);
  });
});

if (touring) void runTour();

function render(s: State): void {
  renderRail($("#rail"), s, handlers);
  renderTabs($("#tabs"), s, handlers);
  for (const p of document.querySelectorAll<HTMLElement>(".panel")) p.hidden = p.dataset["stage"] !== s.stage;
  switch (s.stage) {
    case "consent":
      renderConsent($("#consent-body"), s, handlers);
      break;
    case "talk":
      renderTalk(s, handlers, {
        transcript: $("#transcript"),
        convo: $("#convo"),
        qa: $("#qa-list"),
        qaSummary: $("#qa-summary"),
        chief: $("#chief"),
        mentioned: $("#mentioned"),
        speaker: $("#speaker-seg"),
        lead: $("#talk-lead"),
      });
      break;
    case "diagnose":
      renderExam(s, handlers, { vitals: $("#vitals"), list: $("#exam-list") });
      renderDx($("#dx-list"), s, handlers);
      break;
    case "plan":
      renderPlan($("#plan-body"), s, handlers);
      break;
    case "review":
      renderReadBack($("#readback"), s, handlers);
      renderRx($("#rx-body"), s, handlers);
      renderReview($("#review-body"), $("#confirm-area"), s, handlers);
      break;
    case "done":
      renderDone($("#done-body"), s, handlers, qrDataUrl);
      break;
  }
  dock.el.hidden = s.stage === "done";
  dock.setLangLabel(
    s.stage === "talk" || s.stage === "consent"
      ? `Patient language: ${languageName(s.patient.preferredLanguage)}`
      : s.stage === "done"
        ? null
        : "Dictation → English record",
  );
}

function goto(stage: Stage, opts: { silent?: boolean } = {}): void {
  const s = store.get();
  if (s.locked && stage !== "done" && stage !== "review") stage = "done";
  if (!s.locked && stage === "done") stage = "review";
  if (stage === "talk" && !s.visit.consent) stage = "consent";
  if (micOpen()) stopMic();
  store.set({ stage, ui: { ...s.ui, editing: null } });
  dock.setState(
    s.visit.consent?.given === false && stage === "talk" ? "blocked" : "idle",
    micLabel(stage),
    "",
  );
  if ((DICTATION_STAGES as readonly string[]).includes(stage))
    setTimeout(() => boxes[stage as DictStage].focus(), 50);
  void opts;
}

function micLabel(stage: Stage): string {
  switch (stage) {
    case "consent":
      return "Tap to ask the patient";
    case "talk":
      return `Tap to record the conversation (${languageName(patientLang())})`;
    case "diagnose":
      return "Tap to dictate findings and diagnosis";
    case "plan":
      return "Tap to dictate the plan";
    case "review":
      return "Tap to dictate medicines";
    default:
      return "";
  }
}

function stageIndex(stage: Stage): number {
  return STAGES.findIndex((x) => x.id === stage);
}

async function micToggle(): Promise<void> {
  const s = store.get();
  if (micOpen()) {
    stopMic();
    return;
  }
  if (s.locked) return;
  const cloud = cfg.sttProvider === "cloud";
  if (!cloud && !speechRecognitionAvailable()) {
    dock.setState("blocked", "Live mic needs Chrome or Edge", "Wispr Flow dictation and typing still work.");
    toast("Live mic needs Chrome or Edge. Wispr Flow dictation and typing still work.", { tone: "warn" });
    return;
  }
  stopSpeaking();
  if (s.stage === "consent") return askConsent();
  if (s.stage === "done") return;
  if (s.stage === "talk" && !s.visit.consent?.given) {
    toast("Consent first. Ask the patient on the Consent step.", { tone: "warn" });
    goto("consent");
    return;
  }
  if (cloud) await startCloud(s.stage);
  else startRecognizer(s.stage);
}

function micOpen(): boolean {
  return Boolean(recognizer || cloudRec);
}

function setMicSub(text: string): void {
  const el = dock.el.querySelector(".mic-sub");
  if (el) el.textContent = text;
}

/** Cloud speech: record in chunks cut at pauses; each chunk is transcribed (and translated) on the server. */
async function startCloud(stage: Stage): Promise<void> {
  const conversation = stage === "talk";
  const lang = conversation ? patientLang() : "en-IN";
  const mode: SttMode = conversation ? "conversation" : "dictation";
  micStage = stage;
  dictationFinal = "";
  earcon.start();
  const rec = createChunkRecorder({
    silenceMs: conversation ? 1000 : 1300,
    onLevel: (v) => {
      dock.setLevel(v);
      if (v > 0.12) resetSilence(stage);
    },
    onChunk: (wav) => {
      cloudInflight++;
      showTranscribing(stage);
      const job = transcribe(wav, lang, mode);
      cloudQueue = cloudQueue
        .then(() => job.then((t) => onCloudText(stage, t), onCloudError))
        .catch(() => undefined)
        .finally(() => {
          cloudInflight--;
          showTranscribing(stage);
        });
    },
  });
  cloudRec = rec;
  try {
    await rec.start();
  } catch {
    cloudRec = null;
    dock.setState(
      "blocked",
      "Microphone blocked",
      "Click the lock icon in the address bar → allow the microphone. Or dictate with Wispr Flow.",
    );
    toast("Microphone blocked. Allow it from the address bar, or dictate with Wispr Flow.", {
      tone: "danger",
    });
    return;
  }
  if (cloudRec !== rec) return;
  dock.setState(
    "listening",
    conversation ? `Listening · ${languageName(lang)} · tap to stop` : "Listening… tap or pause to finish",
    conversation ? "Say “Dictora …” for commands" : "English or your language — written in English",
  );
  resetSilence(stage);
}

function showTranscribing(stage: Stage): void {
  const busy = cloudInflight > 0 ? "Transcribing…" : "";
  if (stage === "talk") $("#interim").textContent = busy;
  else if (cloudRec) setMicSub(busy);
}

function onCloudText(stage: Stage, t: Transcript): void {
  const text = t.text.trim();
  const english = (t.english || t.text).trim();
  if (!text && !english) return;
  const ctx = stage === "talk" ? "conversation" : "dictation";
  const cmd = parseCommand(english, ctx) ?? (english !== text ? parseCommand(text, ctx) : null);
  if (cmd) {
    void runCommand(cmd);
    return;
  }
  if (stage === "talk") {
    addSegment({
      speaker: store.get().speaker,
      lang: t.lang || patientLang(),
      text: text || english,
      english: english && english !== text ? english : undefined,
      at: new Date().toISOString(),
      source: "cloud",
    });
  } else {
    dictationFinal = `${dictationFinal} ${english}`.trim();
    boxes[stage as DictStage].setLive(dictationFinal);
  }
}

function onCloudError(err: unknown): void {
  if (Date.now() - lastSttErrorAt < 8000) return;
  lastSttErrorAt = Date.now();
  toast(
    err instanceof ApiErr
      ? `${err.message} ${err.hint}`
      : "Speech service didn't answer. Try again, or type.",
    { tone: "warn" },
  );
}

/** One short answer by voice (yes/no, a missing dose). Returns English when it can. */
async function hear(lang: string, timeoutMs: number, mode: SttMode = "dictation"): Promise<string | null> {
  if (cfg.sttProvider === "cloud") {
    const t = await listenOnceCloud(lang, timeoutMs, {
      mode,
      onLevel: (v) => dock.setLevel(v),
      onStatus: setMicSub,
    });
    if (t) setMicSub(`“${t.text}”`);
    return t ? t.english || t.text : null;
  }
  if (!speechRecognitionAvailable()) return null;
  return listenOnce(lang, timeoutMs, (t) => setMicSub(`“${t}”`));
}

function startRecognizer(stage: Stage): void {
  const lang = stage === "talk" ? patientLang() : "en-IN";
  micStage = stage;
  const conversation = stage === "talk";
  dictationFinal = "";
  recognizer = createRecognizer(lang, true, {
    onInterim: (t) => {
      if (conversation) $("#interim").textContent = t;
      else boxes[stage as DictStage].setLive(`${dictationFinal} ${t}`.trim());
      resetSilence(stage);
    },
    onFinal: (t, conf) => {
      resetSilence(stage);
      const cmd = parseCommand(t, conversation ? "conversation" : "dictation");
      if (cmd) {
        void runCommand(cmd);
        return;
      }
      if (conversation) {
        $("#interim").textContent = "";
        addSegment(
          { speaker: store.get().speaker, lang, text: t, at: new Date().toISOString(), source: "webspeech" },
          conf,
        );
      } else {
        dictationFinal = `${dictationFinal} ${t}`.trim();
        boxes[stage as DictStage].setLive(dictationFinal);
      }
    },
    onError: (code) => {
      if (code === "not-allowed") {
        dock.setState(
          "blocked",
          "Microphone blocked",
          "Click the lock icon in the address bar → allow the microphone. Or dictate with Wispr Flow.",
        );
        toast("Microphone blocked. Allow it from the address bar, or dictate with Wispr Flow.", {
          tone: "danger",
        });
        cleanupMic();
      } else if (code === "network") {
        toast("Speech service unreachable. Use Wispr Flow dictation or type.", { tone: "warn" });
      }
    },
    onEnd: () => {
      if (recognizer && !recognizer.active) finishMic(stage);
    },
  });
  recognizer.start();
  earcon.start();
  stopLevel = startLevelMeter((v) => dock.setLevel(v));
  dock.setState(
    "listening",
    conversation ? `Listening · ${languageName(lang)} · tap to stop` : "Listening… tap or pause to finish",
    conversation ? "Say “Dictora …” for commands" : "",
  );
  resetSilence(stage);
}

function resetSilence(stage: Stage): void {
  clearTimeout(silenceTimer);
  if (stage === "talk") return;
  silenceTimer = window.setTimeout(() => stopMic(), 8000);
}

function stopMic(): void {
  if (cloudRec) {
    const rec = cloudRec;
    const stage = micStage;
    cloudRec = null;
    clearTimeout(silenceTimer);
    dock.setState("processing", "Transcribing…", "");
    void rec.stop().then(async () => {
      earcon.stop();
      await cloudQueue;
      afterMic(stage);
    });
    return;
  }
  if (!recognizer) return;
  const stage = store.get().stage;
  recognizer.stop();
  finishMic(stage);
}

function cleanupMic(): void {
  clearTimeout(silenceTimer);
  stopLevel?.();
  stopLevel = null;
  recognizer = null;
}

function finishMic(stage: Stage): void {
  if (!recognizer) return;
  cleanupMic();
  earcon.stop();
  afterMic(stage, "webspeech");
}

function afterMic(stage: Stage, source: DictationSource = "cloud"): void {
  $("#interim").textContent = "";
  dock.setState("idle", micLabel(store.get().stage), "");
  if (stage === "talk") {
    if (store.get().segments.length > store.get().processedSegments) void processTalk();
  } else if ((DICTATION_STAGES as readonly string[]).includes(stage)) {
    const box = boxes[stage as DictStage];
    if (box.textarea.value.trim()) box.submitNow(source);
  }
}

function addSegment(seg: Segment, confidence: number | null = null): void {
  const s = store.get();
  store.set({ segments: [...s.segments, seg] });
  void api("POST", `/visits/${s.visit.id}/segments`, [
    {
      stage: "talk",
      speaker: seg.speaker,
      lang: seg.lang,
      text: seg.text,
      source:
        seg.source === "scripted" ||
        seg.source === "wispr" ||
        seg.source === "typed" ||
        seg.source === "cloud"
          ? seg.source
          : "webspeech",
      confidence,
      at: seg.at,
    },
  ]).catch(() => undefined);
  const list = document.getElementById("transcript");
  list?.lastElementChild?.scrollIntoView({ block: "nearest" });
}

function onTalkText(text: string, source: DictationSource): void {
  const cmd = parseCommand(text, "conversation");
  if (cmd) return void runCommand(cmd);
  for (const line of text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)) {
    const m = /^(dr|doctor|pt|patient)\s*[:-]\s*(.*)$/i.exec(line);
    addSegment({
      speaker: m ? (/^d/i.test(m[1]!) ? "doctor" : "patient") : store.get().speaker,
      lang: patientLang(),
      text: m ? m[2]! : line,
      at: new Date().toISOString(),
      source,
    });
  }
}

async function processTalk(scripted = false): Promise<void> {
  const s = store.get();
  const fresh = s.segments.slice(s.processedSegments);
  if (!fresh.length) {
    toast("Nothing new to write up yet — record or dictate the conversation first.");
    return;
  }
  const text = renderTranscript(
    fresh.map((x) => ({ speaker: x.speaker, lang: x.lang, text: x.text, english: x.english })),
  );
  store.set({ processedSegments: s.segments.length });
  await structure(
    "qa",
    text,
    scripted ? "scripted" : cfg.sttProvider === "cloud" ? "cloud" : "webspeech",
    scripted,
  );
}

async function onDictation(stage: DictStage, text: string, source: DictationSource): Promise<void> {
  const cmd = parseCommand(text, "dictation");
  if (cmd) {
    await runCommand(cmd);
    return;
  }
  let targets: StageName[] = STAGE_TO_LLM[stage];
  let body = text;
  const prefix =
    /^\s*(findings?|examination|o\/e|diagnosis|dx|rx|plan|test|tests|nurse|advice|follow[- ]?up)\s*[:-]\s*/i.exec(
      text,
    );
  if (prefix) {
    const p = prefix[1]!.toLowerCase();
    if (/^(finding|examination|o\/e)/.test(p)) {
      targets = ["findings"];
      body = text.slice(prefix[0].length);
    } else if (/^(diagnosis|dx)/.test(p)) {
      targets = ["diagnosis"];
      body = text.slice(prefix[0].length);
    } else targets = ["plan"];
  }
  await structureMany(targets, body, source, source === "scripted");
}

function quickRules(stage: StageName, text: string) {
  if (stage === "plan") return parsePlan(text);
  if (stage === "findings") return parseFindings(splitFindingsAndDiagnosis(text).findings);
  return parseDiagnosis(splitFindingsAndDiagnosis(text).diagnosis);
}

function structure(
  stage: StageName,
  text: string,
  source: DictationSource | "webspeech",
  scripted: boolean,
): Promise<void> {
  return structureMany([stage], text, source, scripted);
}

/** Sends one dictation to one or more stages in parallel, then applies the patches in order. */
async function structureMany(
  stages: StageName[],
  text: string,
  source: DictationSource | "webspeech",
  scripted: boolean,
): Promise<void> {
  const s = store.get();
  const before = s.note;
  const patient = { allergies: s.patient.allergies };
  if (cfg.llmMode === "live" && !scripted && !stages.includes("qa")) {
    let quick = before;
    for (const st of stages)
      quick = applyPatch(
        quick,
        toPatch(st, quickRules(st, text), "rules", () => crypto.randomUUID(), patient, quick),
        patient,
      ).note;
    store.setNote(quick, { save: false });
  }
  dock.setState(
    "processing",
    stages.includes("qa") ? "Writing up the conversation…" : "Filing what you said…",
    "",
  );
  try {
    const results = await Promise.all(
      stages.map((stage) =>
        api<StageResponse>("POST", "/ai/structure", { visitId: s.visit.id, stage, text, scripted, source }),
      ),
    );
    let note = before;
    const added: { section: string; id: string }[] = [];
    const updated: string[] = [];
    for (const res of results) {
      const r = applyPatch(note, res.patch, patient);
      note = r.note;
      added.push(...r.added);
      updated.push(...r.updated);
    }
    undoSnapshot = before;
    store.setNote(note);
    store.ui({ highlight: new Set([...added.map((a) => a.id), ...updated]) });
    const sections = [...new Set(added.map((a) => sectionLabel(a.section)))];
    const warnings = [...new Set(results.flatMap((r) => r.warnings))];
    const msg =
      updated.length && !added.length
        ? "Updated the existing medicine row"
        : sections.length
          ? `Filed under ${sections.join(" · ")}`
          : "Nothing new recognised — check the wording.";
    toast(
      `${msg}${results.some((r) => r.mode === "rules") ? " (Rules mode)" : ""}${warnings.length ? ` · ${warnings.join("; ")}` : ""}`,
      {
        tone: sections.length || updated.length ? "info" : "warn",
        action: sections.length ? { label: "Undo", run: () => undo() } : undefined,
      },
    );
  } catch (err) {
    store.setNote(before, { save: false });
    toast(err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not process that. Try again.", {
      tone: "danger",
    });
  } finally {
    dock.setState(micOpen() ? "listening" : "idle", micLabel(store.get().stage), "");
  }
}

function sectionLabel(section: string): string {
  return (
    {
      conversation: "Conversation",
      qa: "Q&A summary",
      vitals: "Vitals",
      exam: "Examination",
      diagnosis: "Diagnosis",
      rx: "Prescription",
      investigations: "Investigations",
      nursing: "Nursing",
      advice: "Advice",
      followUp: "Follow-up",
      referral: "Referral",
    }[section] ?? section
  );
}

async function runCommand(cmd: CommandIntent): Promise<void> {
  const s = store.get();
  const idx = stageIndex(s.stage);
  void api("POST", `/visits/${s.visit.id}/audit`, { type: "command", payload: { intent: cmd.intent } }).catch(
    () => undefined,
  );
  switch (cmd.intent) {
    case "next":
      if (s.stage === "talk" && s.segments.length > s.processedSegments) await processTalk();
      if (idx >= 0 && idx < STAGES.length - 1) goto(STAGES[idx + 1]!.id);
      break;
    case "back":
      if (idx > 0) goto(STAGES[idx - 1]!.id);
      break;
    case "go":
      goto(cmd.stage);
      break;
    case "stop":
      stopMic();
      break;
    case "listen":
      if (!micOpen()) await micToggle();
      break;
    case "delete_last": {
      const rx = s.note.plan.rx.at(-1);
      if (rx) deleteItem("rx", rx.id);
      else toast("No medicine to delete.");
      break;
    }
    case "delete_row": {
      const rx = s.note.plan.rx[cmd.row - 1];
      if (rx) deleteItem("rx", rx.id);
      else toast(`There is no medicine ${cmd.row}.`);
      break;
    }
    case "read_back":
      if (s.stage !== "review") goto("review", { silent: true });
      await runReadBack();
      break;
    case "confirm":
      await confirm();
      break;
    case "last_visit":
      await readLastVisit();
      break;
    case "repeat_rx":
      repeatLastRx();
      break;
    case "allergies": {
      const a = s.patient.allergies;
      const text = a.length ? `Allergies on file: ${a.join(", ")}.` : "No allergies recorded.";
      toast(text, { tone: a.length ? "danger" : "info" });
      await speakOut(text, "en-IN");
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
      pendingAnswer?.(cmd.intent);
      break;
    case "repeat":
      if (s.ui.readText) await speakOut(s.ui.readText, "en-IN");
      break;
  }
}

async function speakOut(text: string, lang: string): Promise<boolean> {
  const wasListening = micOpen();
  if (wasListening) stopMic();
  dock.setState("speaking", "Speaking…", "");
  const r = await speak(text, lang);
  dock.setState(
    "idle",
    micLabel(store.get().stage),
    r.spoken ? "" : `No ${languageName(lang)} voice on this device — text shown on screen.`,
  );
  return r.spoken;
}

async function askConsent(scriptedAnswer?: string): Promise<void> {
  const lang = patientLang();
  const spoken = await speakOut(CONSENT_TEXT[lang], lang);
  if (!spoken)
    toast(`No ${languageName(lang)} voice installed — read the consent text to the patient.`, {
      tone: "warn",
    });
  let heard: string | null = null;
  let heardEnglish: string | null = null;
  if (scriptedAnswer) {
    dock.setState("listening", "Listening for the patient's answer…", "");
    await playWords(scriptedAnswer, (t) => (dock.el.querySelector(".mic-sub")!.textContent = `“${t}”`), {
      wordsPerSec: 3,
      onLevel: (v) => dock.setLevel(v),
    });
    heard = scriptedAnswer;
  } else if (cfg.sttProvider === "cloud") {
    dock.setState("listening", "Listening for the patient's answer…", "Yes / no in their language");
    earcon.start();
    const t = await listenOnceCloud(lang, 7000, { onLevel: (v) => dock.setLevel(v), onStatus: setMicSub });
    earcon.stop();
    if (t) {
      heard = t.text || t.english;
      heardEnglish = t.english;
    }
  } else if (speechRecognitionAvailable()) {
    dock.setState("listening", "Listening for the patient's answer…", "Haan / yes · Nahi / no");
    earcon.start();
    heard = await listenOnce(lang, 6000, (t) => setMicSub(`“${t}”`));
    earcon.stop();
  }
  dock.setState("idle", micLabel("consent"), "");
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
  const s = store.get();
  const visit = await api<Visit>("POST", `/visits/${s.visit.id}/consent`, {
    given,
    method,
    language: patientLang(),
    transcript,
  });
  store.set({ visit });
  if (given) {
    earcon.done();
    setTimeout(() => goto("talk"), 900);
  } else {
    toast("Recording is off for this patient. You can still dictate your own notes.", { tone: "warn" });
    setTimeout(() => goto("diagnose"), 900);
  }
}

function mutate(fn: (n: ConsultationNote) => void, opts: { snapshot?: boolean } = {}): void {
  const before = store.get().note;
  const n = structuredClone(before);
  fn(n);
  if (opts.snapshot) undoSnapshot = before;
  store.setNote(n);
}

function undo(): void {
  if (!undoSnapshot) {
    toast("Nothing to undo.");
    return;
  }
  const snap = undoSnapshot;
  undoSnapshot = null;
  store.setNote(snap);
  toast("Undone.");
}

function deleteItem(section: string, id: string): void {
  let label = "item";
  mutate(
    (n) => {
      if (section === "rx") {
        label = rxDisplayName(
          n.plan.rx.find((r) => r.id === id) ?? { generic: "medicine", drugSpoken: "medicine" },
        );
        n.plan.rx = n.plan.rx.filter((r) => r.id !== id);
      } else if (section === "investigations")
        n.plan.investigations = n.plan.investigations.filter((r) => r.id !== id);
      else if (section === "nursing") n.plan.nursing = n.plan.nursing.filter((r) => r.id !== id);
      else if (section === "advice") n.plan.advice = n.plan.advice.filter((r) => r.id !== id);
      else if (section === "followUp") n.plan.followUp = null;
      else if (section === "referral") n.plan.referral = null;
      else if (section === "qa") n.qa = n.qa.filter((r) => r.id !== id);
      else if (section === "exam") n.findings.exam = n.findings.exam.filter((r) => r.id !== id);
      else if (section === "diagnosis") n.diagnosis = n.diagnosis.filter((r) => r.id !== id);
    },
    { snapshot: true },
  );
  void api("POST", `/visits/${store.get().visit.id}/audit`, { type: "delete", payload: { section } }).catch(
    () => undefined,
  );
  toast(`Deleted ${label}.`, { action: { label: "Undo", run: () => undo() } });
}

function auditEdit(aiFilled: boolean, field: string): void {
  void api("POST", `/visits/${store.get().visit.id}/audit`, {
    type: "edit",
    payload: { field, aiFilled },
  }).catch(() => undefined);
}

function editRx(id: string, field: string, value: string): void {
  const v = value.trim();
  mutate((n) => {
    const rx = n.plan.rx.find((r) => r.id === id);
    if (!rx) return;
    const aiFilled = rx.provenance !== "doctor";
    const before = JSON.stringify(rx);
    if (field === "strength") rx.strength = v || null;
    else if (field === "dose") rx.dose = v || null;
    else if (field === "pattern") {
      const pm = /^([0-2½])\s*-\s*([0-2½])\s*-\s*([0-2½])(?:\s*-\s*([0-2½]))?$/.exec(v);
      if (pm) {
        rx.pattern = pm.slice(1).filter(Boolean).join("-");
        rx.frequency = frequencyFromPattern(rx.pattern);
      } else if (v) {
        const f = v.toUpperCase().replace(/[^A-Z0-9]/g, "") as RxItem["frequency"];
        const parsed = parsePlan(`${rxDisplayName(rx)} ${v}`).rx[0];
        rx.frequency =
          parsed?.frequency ??
          (["OD", "BD", "TDS", "QID", "HS", "SOS", "STAT"].includes(f ?? "") ? f : rx.frequency);
        rx.pattern = parsed?.pattern ?? patternFromFrequency(rx.frequency);
      } else {
        rx.frequency = null;
        rx.pattern = null;
      }
    } else if (field === "timing") {
      const t = v.toLowerCase();
      rx.timing = /after/.test(t)
        ? "after_food"
        : /before/.test(t)
          ? "before_food"
          : /empty|khali/.test(t)
            ? "empty_stomach"
            : /with/.test(t)
              ? "with_food"
              : /bed|night/.test(t)
                ? "bedtime"
                : t
                  ? "any"
                  : null;
    } else if (field === "duration") {
      const m = /(\d+(?:\.\d+)?)\s*(d|day|days|w|wk|week|weeks|m|month|months)?/i.exec(v);
      if (m) {
        rx.durationValue = Number(m[1]);
        const u = (m[2] ?? "days").toLowerCase();
        rx.durationUnit = u.startsWith("w") ? "weeks" : u.startsWith("m") ? "months" : "days";
      } else {
        rx.durationValue = null;
        rx.durationUnit = null;
      }
    }
    if (JSON.stringify(rx) !== before) {
      rx.provenance = "doctor";
      rx.readBack = "pending";
      auditEdit(aiFilled, field);
    }
  });
  store.ui({ editing: null });
}

function editText(section: "diagnosis" | "qa-answer" | "exam" | "advice", id: string, value: string): void {
  const v = value.trim();
  mutate((n) => {
    if (section === "diagnosis") {
      const d = n.diagnosis.find((x) => x.id === id);
      if (d && v && v !== d.text) {
        auditEdit(d.provenance !== "doctor", "diagnosis");
        d.text = v;
        d.provenance = "doctor";
      }
    }
  });
  store.ui({ editing: null });
}

function flagAction(rxId: string, flag: Flag, option: string): void {
  mutate((n) => {
    const rx = n.plan.rx.find((r) => r.id === rxId);
    if (!rx) return;
    if (flag.kind === "sound_alike" || (flag.kind === "not_in_formulary" && option !== "keep")) {
      const hit = matchDrugName(option);
      if (hit && hit.entry.generic !== rx.generic) {
        rx.generic = hit.entry.generic;
        rx.formularyId = hit.entry.id;
        rx.brand = null;
        rx.drugSpoken = option;
        rx.readBack = "pending";
        auditEdit(true, "drug");
      }
      rx.overrides.push({ kind: "sound_alike", field: "drug", reason: `Doctor confirmed ${rx.generic}` });
      if (flag.kind === "not_in_formulary" && hit) {
        const norm = normalizeRx({ ...rx, generic: hit.entry.generic, sourceText: rx.sourceText });
        rx.form ??= norm.form;
        rx.route ??= norm.route;
      }
    } else {
      const reason =
        option === "override" ? (prompt("Reason for overriding the allergy warning?") ?? "") : option;
      if (option === "override" && !reason.trim()) return;
      rx.overrides.push({ kind: flag.kind, field: flag.field, reason });
      void api("POST", `/visits/${store.get().visit.id}/audit`, {
        type: "override",
        payload: { kind: flag.kind, field: flag.field },
      }).catch(() => undefined);
      if (flag.kind === "missing_field" && option === "as directed")
        rx.instructions = [rx.instructions, `${flag.field} as directed`].filter(Boolean).join("; ");
    }
  });
}

async function addAllergy(allergy: string): Promise<void> {
  const s = store.get();
  const patient = await api<Patient>("PATCH", `/patients/${s.patient.id}`, {
    allergies: [...s.patient.allergies, allergy],
  });
  store.set({ patient });
  store.setNote(store.get().note);
  toast(`Added allergy: ${allergy}`, { tone: "danger" });
}

async function readLastVisit(): Promise<void> {
  const lv = store.get().lastVisit;
  const text = lv
    ? `Last visit on ${new Date(lv.date).toDateString()}. Diagnosis: ${lv.diagnosis.join(", ") || "not recorded"}. Medicines: ${lv.rx.join("; ")}.`
    : "This is the patient's first visit.";
  toast(text, { ms: 8000 });
  await speakOut(text, "en-IN");
}

function repeatLastRx(): void {
  const lv = store.get().lastVisit;
  if (!lv?.rxItems.length) {
    toast("No previous prescription to repeat.");
    return;
  }
  mutate(
    (n) => {
      for (const item of lv.rxItems as RxItem[]) {
        if (n.plan.rx.some((r) => r.formularyId && r.formularyId === item.formularyId)) continue;
        n.plan.rx.push({
          ...item,
          id: crypto.randomUUID(),
          provenance: "ai",
          readBack: "pending",
          overrides: [],
          flags: [],
        });
      }
    },
    { snapshot: true },
  );
  goto("review");
  toast("Copied the last prescription as drafts — each one will be read back.", {
    action: { label: "Undo", run: () => undo() },
  });
}

function skipReadBack(): void {
  mutate((n) => {
    n.readBackSkipped = true;
    for (const r of n.plan.rx) if (r.readBack === "pending") r.readBack = "skipped";
  });
  void api("POST", `/visits/${store.get().visit.id}/audit`, { type: "readback_skip", payload: {} }).catch(
    () => undefined,
  );
  toast("Read-back skipped — this is recorded in the audit log.", { tone: "warn" });
}

function waitAnswer(timeoutMs: number, scripted?: "yes" | "no"): Promise<"yes" | "no" | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (a: "yes" | "no" | null) => {
      if (done) return;
      done = true;
      pendingAnswer = null;
      resolve(a);
    };
    pendingAnswer = (a) => finish(a);
    if (scripted) {
      dock.setState("listening", "Listening for yes / no…", "");
      void playWords(
        scripted === "yes" ? "Yes." : "No.",
        (t) => (dock.el.querySelector(".mic-sub")!.textContent = `“${t}”`),
        { wordsPerSec: 2, onLevel: (v) => dock.setLevel(v) },
      ).then(() => {
        dock.setState("idle", micLabel("review"), "");
        finish(scripted);
      });
      return;
    }
    if (cfg.sttProvider === "cloud" || speechRecognitionAvailable()) {
      dock.setState("listening", "Say yes / haan — or no", "Or tap ✓ / Change");
      earcon.start();
      void hear("en-IN", timeoutMs).then((t) => {
        earcon.stop();
        dock.setState("idle", micLabel("review"), done ? "" : "Tap ✓ Correct or Change");
        const yn = t ? parseYesNo(t) : null;
        if (yn === "yes" || yn === "no") finish(yn);
      });
    }
  });
}

async function runReadBack(scripted?: { answers: ("yes" | "no")[] }): Promise<void> {
  if (readingBack) return;
  readingBack = true;
  stopMic();
  let answerIdx = 0;
  try {
    for (let guard = 0; guard < 12; guard++) {
      const s = store.get();
      const idx = s.note.plan.rx.findIndex((r) => r.readBack !== "confirmed");
      if (idx < 0) break;
      const rx = s.note.plan.rx[idx]!;
      const text = readBackText(rx, idx);
      store.ui({ readingId: rx.id, readText: text });
      document.querySelector(`[data-rx="${rx.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      await speakOut(text, "en-IN");
      if (rx.flags.some((f) => f.kind === "allergy")) {
        toast(`${rxDisplayName(rx)}: allergy warning — remove it or override.`, { tone: "danger" });
        goto("review");
        return;
      }
      if (rx.flags.some((f) => f.kind === "missing_field")) {
        const flag = rx.flags.find((f) => f.kind === "missing_field")!;
        dock.setState("listening", `Say the ${flag.field} for ${rxDisplayName(rx)}`, "");
        let said: string | null = null;
        if ((cfg.sttProvider === "cloud" || speechRecognitionAvailable()) && !scripted) {
          earcon.start();
          said = await hear("en-IN", 7000);
          earcon.stop();
        }
        dock.setState("idle", micLabel("review"), "");
        if (said) {
          await structure("plan", `${rx.generic ?? rx.drugSpoken} ${said}`, "webspeech", false);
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
      const ans = await waitAnswer(5000, scripted?.answers[answerIdx++]);
      if (ans === "yes") {
        mutate((n) => {
          const r = n.plan.rx.find((x) => x.id === rx.id);
          if (r) r.readBack = "confirmed";
        });
        void api("POST", `/visits/${s.visit.id}/audit`, { type: "readback_yes", payload: {} }).catch(
          () => undefined,
        );
      } else if (ans === "no") {
        void api("POST", `/visits/${s.visit.id}/audit`, { type: "readback_no", payload: {} }).catch(
          () => undefined,
        );
        goto("review");
        store.ui({ editing: { id: rx.id, field: "dose" } });
        toast(`Correct ${rxDisplayName(rx)} — click a cell or dictate “${rx.generic ?? rx.drugSpoken} …”.`);
        return;
      } else {
        return;
      }
    }
    store.ui({ readingId: null, readText: null });
    if (store.get().note.plan.rx.length)
      await speakOut("All medicines confirmed. Say confirm to finish.", "en-IN");
  } finally {
    readingBack = false;
    pendingAnswer = null;
    store.ui({ readingId: null, readText: null });
  }
}

async function confirm(): Promise<void> {
  const s = store.get();
  if (s.locked) return;
  if (s.stage !== "review") goto("review", { silent: true });
  const blocking = blockingIssues(store.get().note);
  if (blocking.length) {
    const onlyReadBack = blocking.every((b) => b.kind === "readback_pending");
    if (onlyReadBack) {
      await runReadBack();
      if (blockingIssues(store.get().note).length) return;
    } else {
      toast(`${blocking.length} item(s) need your check before confirming.`, { tone: "warn" });
      await speakOut(`${blocking.length} items need your check before confirming.`, "en-IN");
      return;
    }
  }
  try {
    await store.saveNow();
    const res = await api<{ visit: Visit; shareCode: string; shareUrl: string }>(
      "POST",
      `/visits/${s.visit.id}/confirm`,
      {},
      { headers: { "idempotency-key": `confirm-${s.visit.id}-${store.get().version}` } },
    );
    store.set({ visit: res.visit, locked: true });
    store.ui({ shareUrl: res.shareUrl });
    earcon.done();
    goto("done");
    await loadDone();
  } catch (err) {
    if (err instanceof ApiErr && err.code === "blocked") {
      toast(`${err.message} ${err.hint}`, { tone: "warn" });
    } else
      toast(err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not confirm. Try again.", {
        tone: "danger",
      });
  }
}

async function loadDone(): Promise<void> {
  const s = store.get();
  const shareUrl =
    s.ui.shareUrl ?? (s.visit.shareCode ? `${location.origin}/patient/?code=${s.visit.shareCode}` : null);
  if (shareUrl) {
    store.ui({ shareUrl });
    qrDataUrl = await QRCode.toDataURL(shareUrl, {
      margin: 1,
      width: 264,
      color: { dark: "#0f1e2a", light: "#ffffff" },
    });
  }
  await loadInstructions(s.patient.preferredLanguage);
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
  if (channel === "copy") {
    try {
      await navigator.clipboard.writeText(msg);
      store.ui({ sent: "Message copied — paste it into any chat app." });
    } catch {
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
  void api("POST", `/visits/${s.visit.id}/audit`, { type: "send_rx", payload: { channel } }).catch(
    () => undefined,
  );
  const text = encodeURIComponent(msg);
  if (channel === "whatsapp") {
    window.open(`https://wa.me/91${phone}?text=${text}`, "_blank", "noopener");
    store.ui({ sent: `WhatsApp opened for +91 ${phone} with the prescription — tap Send there.` });
  } else {
    location.href = `sms:+91${phone}?body=${text}`;
    store.ui({ sent: `SMS opened for +91 ${phone} with the prescription.` });
  }
}

async function loadInstructions(lang: string): Promise<string> {
  const s = store.get();
  const r = await api<{ text: string }>("POST", "/ai/instructions", { visitId: s.visit.id, language: lang });
  store.ui({ instructions: { lang, text: r.text } });
  if (store.get().locked) refreshMessage();
  return r.text;
}

async function playInstructions(lang: string): Promise<void> {
  const s = store.get();
  const text = s.ui.instructions?.lang === lang ? s.ui.instructions.text : await loadInstructions(lang);
  void api("POST", `/visits/${s.visit.id}/audit`, { type: "play_patient", payload: { lang } }).catch(
    () => undefined,
  );
  if (!(await canSpeak(lang))) {
    toast(
      `No ${languageName(lang)} voice on this device — show the text to the patient, or use the take-home QR on their phone.`,
      { tone: "warn", ms: 7000 },
    );
    return;
  }
  await speak(text, lang, { rate: 0.9 });
}

function openPrint(doc: string): void {
  void api("POST", `/visits/${store.get().visit.id}/audit`, { type: "print", payload: { doc } }).catch(
    () => undefined,
  );
  window.open(`/print/?visit=${store.get().visit.id}&doc=${doc}`, "_blank", "noopener");
}

async function runTour(): Promise<void> {
  coach = createCoach(() => location.reload());
  const c = coach;
  const step = async (n: number, text: string, voiceNote: string, ms = 0) => {
    c.step(n, text, voiceNote);
    if (ms) await wait(ms);
    await c.gate();
  };
  try {
    if (!store.get().visit.consent) {
      goto("consent");
      await step(
        3,
        "Consent first — Dictora asks the patient in their own language (picked once in the header) and listens for “yes”.",
        "Text-to-speech in the patient's language; the answer is heard by voice.",
        600,
      );
      await askConsent(DEMO.consentAnswer);
      await wait(1200);
    }
    goto("talk");
    await step(
      4,
      "Q&A: doctor and patient just talk — here in Hindi. Speech is transcribed and translated live; on stop Dictora writes the conversation up in English, turn by turn.",
      "Ambient conversation capture in the patient's language, translated to English.",
      800,
    );
    store.set({ speaker: "unknown" });
    dock.setState("listening", "Listening · Hindi · demo", "Scripted voices — try it live after the tour");
    for (const line of DEMO.talk) {
      store.set({ speaker: line.speaker });
      await playWords(line.text, (t) => ($("#interim").textContent = t), {
        wordsPerSec: 5.5,
        onLevel: (v) => dock.setLevel(v),
      });
      $("#interim").textContent = "";
      addSegment({
        speaker: line.speaker,
        lang: line.lang,
        text: line.text,
        at: new Date().toISOString(),
        source: "scripted",
      });
      await wait(250);
    }
    dock.setState("idle", micLabel("talk"), "");
    await processTalk(true);
    await wait(3500);
    await c.gate();

    goto("diagnose");
    await step(
      5,
      "Diagnosis: the doctor speaks findings and the diagnosis in one go. They become bullet points. Dictora never suggests a diagnosis.",
      "Dictate with the mic or Wispr Flow (hold Ctrl+Win) into the box.",
      600,
    );
    await boxes.diagnose.type(`${DEMO.examine} ${DEMO.diagnose}`, "scripted", 11);
    await wait(3200);
    await c.gate();

    goto("plan");
    await step(
      6,
      "Plan: one breath → tests, an injection for the nurse, advice and follow-up, each filed automatically. Medicines said in the same breath go to the Prescription tab.",
      "Auto-filing router.",
      400,
    );
    await boxes.plan.type(DEMO.plan, "scripted", 9);
    await wait(4200);
    await c.gate();

    goto("review", { silent: true });
    await step(
      7,
      "Prescription: Cetirizine is flagged amber — dose and duration were not said. Safety check: if the doctor adds amoxicillin, Dictora flags a red allergy clash (Ramesh is allergic to penicillin).",
      "Checks the doctor's own words against the patient record.",
      400,
    );
    await boxes.review.type(DEMO.allergyTry, "scripted", 14);
    await wait(3200);
    c.step(
      7,
      "The doctor says “Dictora delete last”, then fixes Cetirizine by voice — the amber flag clears.",
      "",
    );
    await onDictation("review", "Dictora delete last", "scripted");
    await wait(1400);
    await boxes.review.type(DEMO.fix, "scripted", 18);
    await wait(2600);
    await c.gate();

    await step(
      8,
      "Every medicine is read back aloud for the doctor's “yes”. Nothing is final until the doctor confirms.",
      "Spoken read-back + spoken “Dictora confirm”.",
      500,
    );
    await runReadBack({ answers: ["yes", "yes", "yes", "yes"] });
    await wait(600);
    await confirm();
    await wait(800);
    await step(
      9,
      "Send: the prescription goes to Ramesh's phone on WhatsApp — in Hindi, with the schedule in English and a link to hear it again. The instructions are also spoken to him now.",
      "Patient-language text-to-speech and a WhatsApp/SMS message.",
      300,
    );
    await playInstructions(store.get().patient.preferredLanguage);
    c.finish(
      h(
        "div",
        { class: "row" },
        h("a", { class: "btn primary", href: "/" }, icon("mic"), "Try it live"),
        h(
          "a",
          { class: "btn", href: `/print/?visit=${store.get().visit.id}&doc=rx`, target: "_blank" },
          "A5 Rx",
        ),
        h("a", { class: "btn", href: "/nursing/" }, "Nurse board"),
        h("a", { class: "btn", href: "/pharmacy/" }, "Pharmacy"),
      ),
    );
  } catch (err) {
    if (!(err instanceof DOMException)) {
      console.error(err);
      toast("The tour stopped. You can continue by hand.", { tone: "warn" });
    }
  }
}
