import { ApiErr } from "../lib/api.ts";
import { $ } from "../lib/dom.ts";
import { useBrowserMic } from "../lib/shell.ts";
import { toast } from "../lib/toast.ts";
import {
  createChunkRecorder,
  listenOnceCloud,
  transcribe,
  type ChunkRecorder,
  type SttMode,
  type Transcript,
} from "../voice/cloud.ts";
import type { DictationSource } from "../voice/dictation-box.ts";
import { earcon } from "../voice/earcons.ts";
import { micProblem } from "../voice/mic-errors.ts";
import { speak, type SpeakResult } from "../voice/speak.ts";
import { createSttFallback } from "../voice/stt-fallback.ts";
import {
  createRecognizer,
  listenOnce,
  speechRecognitionAvailable,
  startLevelMeter,
} from "../voice/webspeech.ts";
import { parseCommand, type CommandIntent } from "../../shared/parse/commands.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import { isDictationStage, type DictationBoxes, type DictStage } from "./dictation.ts";
import type { Dock } from "./dock.ts";
import type { Stage } from "./stages.ts";
import type { Segment, Store } from "./store.ts";

/**
 * The page's voice: the in-app mic (cloud speech in chunks, or the browser's recognizer), one-shot
 * listening for a short answer, and speaking with the mic closed (code rule 7). What the mic hears goes to
 * a voice command, a conversation line or the open step's dictation box. Cloud speech that keeps failing
 * hands the session over to the browser mic.
 */
export function createVoice(deps: {
  cfg: AppConfig;
  store: Store;
  dock: Dock;
  boxes: DictationBoxes;
  patientLang: () => LangCode;
  /** A voice command was heard ("Dictora next"). */
  command: (cmd: CommandIntent) => void;
  /** A conversation line was heard on the Q&A step. */
  heard: (seg: Segment, confidence?: number | null) => void;
  /** The mic closed on the Q&A step with lines not yet written up. */
  writeUp: () => void;
  /** The speech service refused: the patient has not consented yet. */
  needConsent: () => void;
}) {
  const { cfg, store, dock, boxes, patientLang, command, heard, writeUp, needConsent } = deps;

  let recognizer: ReturnType<typeof createRecognizer> | null = null;
  let cloudRec: ChunkRecorder | null = null;
  let cloudQueue: Promise<void> = Promise.resolve();
  let cloudInflight = 0;
  let micStage: Stage = "talk";
  let lastSttErrorAt = 0;
  /** Counts cloud speech failures; a usage limit or outage moves the session to the browser mic. */
  const sttFallback = createSttFallback();
  let stopLevel: (() => void) | null = null;
  let silenceTimer: number | undefined;

  function micOpen(): boolean {
    return Boolean(recognizer || cloudRec);
  }

  /** Cloud speech: record in chunks cut at pauses; each chunk is transcribed (and translated) on the server. */
  async function startCloud(stage: Stage): Promise<void> {
    const conversation = stage === "talk";
    const lang = conversation ? patientLang() : "en-IN";
    const mode: SttMode = conversation ? "conversation" : "dictation";
    micStage = stage;
    if (!conversation) boxes[stage as DictStage].startLive();
    earcon.start();
    const rec = createChunkRecorder({
      silenceMs: conversation ? 1000 : 1300,
      // A conversation chunk is sent at least every 12 s, even if no pause is found.
      maxChunkMs: conversation ? 12_000 : 24_000,
      onLevel: (v) => dock.setLevel(v),
      // Only speech keeps the mic open: steady hall noise no longer stops the auto-stop.
      onSpeech: () => resetSilence(stage),
      onChunk: (wav) => {
        cloudInflight++;
        showTranscribing(stage);
        const job = transcribe(wav, lang, mode, conversation ? store.get().visit.id : undefined);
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
    } catch (err) {
      if (cloudRec !== rec) return; // stopped before the browser answered: not a blocked mic
      cloudRec = null;
      showMicProblem(err);
      return;
    }
    if (cloudRec !== rec) return;
    dock.setState(
      "listening",
      conversation
        ? `Listening in ${languageName(lang)}. Tap to stop.`
        : "Listening. Tap or pause to finish.",
      conversation
        ? "Say “Dictora …” for commands"
        : "Speak English or your language; it is written in English",
    );
    resetSilence(stage);
  }

  function showTranscribing(stage: Stage): void {
    const busy = cloudInflight > 0 ? "Transcribing…" : "";
    if (stage === "talk") $("#interim").textContent = busy;
    else if (cloudRec) dock.setSub(busy);
  }

  function onCloudText(stage: Stage, t: Transcript): void {
    sttFallback.succeeded();
    const text = t.text.trim();
    const english = (t.english || t.text).trim();
    if (!text && !english) return;
    if (stage === "talk" && t.turns?.length) {
      // Heard by voice: one line per turn, each with its own speaker. "Auto" takes the server's roles. A
      // speaker the doctor picked by hand wins for a clip of one voice; when two or more were heard, theirs stand.
      const voices = new Set(t.turns.map((x) => `${x.speaker}:${x.label ?? ""}`)).size;
      const pinned = voices === 1 ? store.get().speaker : "unknown";
      for (const turn of t.turns) {
        const said = turn.text.trim();
        const meaning = (turn.english || turn.text).trim();
        if (!said && !meaning) continue;
        const turnCmd = parseCommand(meaning, "conversation") ?? parseCommand(said, "conversation");
        if (turnCmd) {
          command(turnCmd);
          continue;
        }
        const speaker = pinned !== "unknown" ? pinned : turn.speaker;
        heard({
          speaker,
          ...(speaker === "companion" && turn.label ? { label: turn.label } : {}),
          lang: turn.lang || t.lang || patientLang(),
          text: said || meaning,
          english: meaning && meaning !== said ? meaning : undefined,
          at: new Date().toISOString(),
          source: "cloud",
        });
      }
      return;
    }
    const ctx = stage === "talk" ? "conversation" : "dictation";
    const cmd = parseCommand(english, ctx) ?? (english !== text ? parseCommand(text, ctx) : null);
    if (cmd) {
      command(cmd);
      return;
    }
    if (stage === "talk") {
      heard({
        speaker: store.get().speaker,
        lang: t.lang || patientLang(),
        text: text || english,
        english: english && english !== text ? english : undefined,
        at: new Date().toISOString(),
        source: "cloud",
      });
    } else {
      boxes[stage as DictStage].addFinal(english);
    }
  }

  function onCloudError(err: unknown): void {
    if (err instanceof ApiErr && err.code === "consent_required") {
      stopMic();
      needConsent();
      return;
    }
    if (cfg.sttProvider !== "cloud") return; // already switched: chunks still in flight
    if (sttFallback.failed(err)) return switchToBrowserMic();
    if (Date.now() - lastSttErrorAt < 8000) return;
    lastSttErrorAt = Date.now();
    toast(
      err instanceof ApiErr
        ? `${err.message} ${err.hint}`
        : "Speech service didn't answer. Try again, or type.",
      { tone: "warn" },
    );
  }

  /** A one-shot listen failed: count it toward the switch; the caller already says nothing was heard. */
  function onListenError(err: unknown): void {
    if (cfg.sttProvider === "cloud" && sttFallback.failed(err)) switchToBrowserMic();
  }

  /**
   * Cloud speech is out for this session (a usage limit, an outage): carry on with the browser mic,
   * with one toast. An open mic moves over at once and keeps what the box already holds.
   */
  function switchToBrowserMic(): void {
    useBrowserMic(cfg);
    const browser = speechRecognitionAvailable();
    toast(
      browser
        ? "Cloud speech is unavailable right now, so Dictora switched to the browser mic. Say the last part again."
        : "Cloud speech is unavailable right now. Type, or dictate with Wispr Flow.",
      { tone: "warn", ms: 8000 },
    );
    const rec = cloudRec;
    if (!rec) return;
    const stage = micStage;
    cloudRec = null;
    clearTimeout(silenceTimer);
    void rec.stop();
    if (browser) startRecognizer(stage);
    else {
      earcon.stop();
      dock.setState("idle", dock.label(store.get().stage), "");
    }
  }

  /** The mic did not start: say why, in words the user can act on. */
  function showMicProblem(err: unknown): void {
    const p = micProblem(err);
    dock.setState(p.lasting ? "blocked" : "idle", p.title, p.hint);
    toast(`${p.title}. ${p.hint}`, { tone: "danger", ms: 8000 });
  }

  /** One short answer by voice (yes/no, a missing dose). Returns English when it can. Abort closes the mic. */
  async function hear(
    lang: string,
    timeoutMs: number,
    mode: SttMode = "dictation",
    signal?: AbortSignal,
  ): Promise<string | null> {
    if (cfg.sttProvider === "cloud") {
      const t = await listenOnceCloud(lang, timeoutMs, {
        mode,
        onLevel: (v) => dock.setLevel(v),
        onStatus: dock.setSub,
        signal,
        onError: onListenError,
        onMicError: showMicProblem,
      });
      if (t) {
        sttFallback.succeeded();
        dock.setSub(`“${t.text}”`);
      }
      return t ? t.english || t.text : null;
    }
    if (!speechRecognitionAvailable()) return null;
    return listenOnce(lang, timeoutMs, (t) => dock.setSub(`“${t}”`), signal, showMicProblem);
  }

  function startRecognizer(stage: Stage): void {
    const lang = stage === "talk" ? patientLang() : "en-IN";
    micStage = stage;
    const conversation = stage === "talk";
    if (!conversation) boxes[stage as DictStage].startLive();
    recognizer = createRecognizer(lang, true, {
      onInterim: (t) => {
        if (conversation) $("#interim").textContent = t;
        else boxes[stage as DictStage].setInterim(t);
        resetSilence(stage);
      },
      onFinal: (t, conf) => {
        resetSilence(stage);
        const cmd = parseCommand(t, conversation ? "conversation" : "dictation");
        if (cmd) {
          command(cmd);
          return;
        }
        if (conversation) {
          $("#interim").textContent = "";
          heard(
            {
              speaker: store.get().speaker,
              lang,
              text: t,
              at: new Date().toISOString(),
              source: "webspeech",
            },
            conf,
          );
        } else {
          boxes[stage as DictStage].addFinal(t);
        }
      },
      onError: (code) => {
        if (code === "not-allowed") {
          showMicProblem(code);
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
      conversation
        ? `Listening in ${languageName(lang)}. Tap to stop.`
        : "Listening. Tap or pause to finish.",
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
    idleDock();
    if (stage === "talk") {
      if (store.get().segments.length > store.get().processedSegments) writeUp();
    } else if (isDictationStage(stage)) {
      const box = boxes[stage];
      if (box.textarea.value.trim()) void box.submitNow(source);
    }
  }

  async function speakOut(text: string, lang: string): Promise<SpeakResult> {
    const wasListening = micOpen();
    if (wasListening) stopMic();
    dock.setState("speaking", "Speaking…", "");
    const r = await speak(text, lang);
    idleDock(silentReason(r, lang) ?? "");
    return r;
  }

  /** Back to idle, unless a recording started meanwhile: that recording owns the dock. */
  function idleDock(sub = ""): void {
    if (!micOpen()) dock.setState("idle", dock.label(store.get().stage), sub);
  }

  /** Why nothing was heard; null when it was spoken or stopped on purpose. */
  function silentReason(r: SpeakResult, lang: string): string | null {
    if (r.spoken || r.stopped) return null;
    return r.blocked
      ? "The browser blocked sound on this page. Click anywhere on it once, then try again."
      : `No ${languageName(lang)} voice on this device. The text is on screen.`;
  }

  /** False, and the dock says why, when there is neither cloud speech nor a browser recognizer. */
  function micUsable(): boolean {
    if (cfg.sttProvider === "cloud" || speechRecognitionAvailable()) return true;
    dock.setState("blocked", "Live mic needs Chrome or Edge", "Wispr Flow dictation and typing still work.");
    toast("Live mic needs Chrome or Edge. Wispr Flow dictation and typing still work.", { tone: "warn" });
    return false;
  }

  /** Opens the mic for this step: the conversation on Q&A, dictation on the others. */
  async function startMic(stage: Stage): Promise<void> {
    if (cfg.sttProvider === "cloud") await startCloud(stage);
    else startRecognizer(stage);
  }

  return {
    micOpen,
    micUsable,
    startMic,
    stopMic,
    hear,
    speakOut,
    idleDock,
    showMicProblem,
    onListenError,
    /** Cloud speech answered: the count toward the browser-mic switch starts over. */
    cloudAnswered: (): void => sttFallback.succeeded(),
  };
}

export type Voice = ReturnType<typeof createVoice>;
