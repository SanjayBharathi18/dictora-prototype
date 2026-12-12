import { api, ApiErr } from "../lib/api.ts";
import { toast } from "../lib/toast.ts";
import { listenOnceCloud } from "../voice/cloud.ts";
import { earcon } from "../voice/earcons.ts";
import { stopSpeaking } from "../voice/speak.ts";
import { listenOnce, speechRecognitionAvailable } from "../voice/webspeech.ts";
import { CONSENT_TEXT, languageName } from "../../shared/i18n/languages.ts";
import { parseYesNo } from "../../shared/parse/commands.ts";
import type { AppConfig, LangCode, Visit } from "../../shared/schemas/api.ts";
import type { Dock } from "./dock.ts";
import type { Stage } from "./stages.ts";
import type { Store } from "./store.ts";
import type { Voice } from "./voice.ts";

/**
 * Patient consent before any recording (hard rule 5). The consent question is spoken in the patient's
 * language and her yes or no is heard, or the doctor taps her answer. A refusal turns recording off for
 * this patient; the doctor can still dictate.
 */
export function createConsent(deps: {
  cfg: AppConfig;
  store: Store;
  dock: Dock;
  voice: Pick<Voice, "speakOut" | "idleDock" | "showMicProblem" | "onListenError" | "cloudAnswered">;
  patientLang: () => LangCode;
  goto: (stage: Stage) => void;
}) {
  const { cfg, store, dock, voice, patientLang, goto } = deps;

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
    const listening = (sub: string) => {
      dock.setState("listening", "Listening for the patient's answer…", sub);
      // On a tablet the dock sits below the consent card (BUG-165): bring it into view, so "Listening…" shows.
      dock.el.scrollIntoView({ block: "nearest" });
    };
    if (cfg.sttProvider === "cloud") {
      listening("Yes / no in their language");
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
      listening("Haan / yes · Nahi / no");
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

  return {
    ask: askConsent,
    cancel: cancelConsent,
    /** True while the question is asked or its answer is awaited. */
    asking: (): boolean => consentAsk !== null,
    /** The doctor tapped the patient's answer: it wins over the listener, so consent is saved once. */
    answer(given: boolean, method: "voice" | "tap"): void {
      cancelConsent();
      void saveConsent(given, method, null);
    },
  };
}

export type Consent = ReturnType<typeof createConsent>;
