import { h, icon } from "../lib/dom.ts";
import { useBrowserMic } from "../lib/shell.ts";
import type { DictationSource } from "../voice/dictation-box.ts";
import { listenOnceCloud } from "../voice/cloud.ts";
import { micProblem } from "../voice/mic-errors.ts";
import { listenOnce, speechRecognitionAvailable } from "../voice/webspeech.ts";
import { LANGUAGES, languageLabel } from "../../shared/i18n/languages.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";

/** How long the in-app mic listens for one question or one part of a note. */
const LISTEN_MS = 8000;

/**
 * The in-app mic of the doctor's page (R5.1): one utterance in the chosen language, through cloud speech when the
 * server has it (English comes back with it), else the browser's recognition. States: listening, processing,
 * heard, no mic (C11). Wispr Flow and typing go straight into the text box beside it.
 */
export function createMic(
  cfg: AppConfig,
  opts: {
    id: string;
    label: string;
    onStart?: () => void;
    onInterim?: (text: string) => void;
    onHeard: (text: string, lang: LangCode, source: DictationSource) => void | Promise<void>;
  },
): HTMLElement {
  const lang = h(
    "select",
    { id: `${opts.id}-lang`, class: "lang-select", title: "The language you speak into the in-app mic" },
    LANGUAGES.map((l) =>
      h("option", { value: l.code, selected: l.code === "en-IN" ? true : null }, languageLabel(l.code)),
    ),
  );
  const status = h("span", { class: "mic-label", id: `${opts.id}-status`, role: "status" }, "");
  const mic = h(
    "button",
    { class: "mic", type: "button", "aria-label": opts.label, "aria-describedby": `${opts.id}-status` },
    icon("mic"),
  );
  const set = (state: "" | "listening" | "processing" | "blocked", text: string) => {
    mic.dataset["state"] = state;
    status.textContent = text;
  };

  let listening: AbortController | null = null;
  mic.addEventListener("click", () => {
    if (listening) return listening.abort();
    const code = lang.value as LangCode;
    const ctl = new AbortController();
    listening = ctl;
    set("listening", "Listening…");
    opts.onStart?.();
    void (async () => {
      let heard: string | null = null;
      let source: DictationSource = "webspeech";
      let blocked = false;
      const blockedBy = (err: unknown) => {
        blocked = true;
        const p = micProblem(err);
        set("blocked", `${p.title}. ${p.hint}`);
      };
      try {
        if (cfg.sttProvider === "cloud") {
          source = "cloud";
          const t = await listenOnceCloud(code, LISTEN_MS, {
            mode: "conversation",
            signal: ctl.signal,
            onStatus: (s) => set("processing", s),
            onError: () => useBrowserMic(cfg),
            onMicError: blockedBy,
          });
          heard = t ? t.english.trim() || t.text : null;
        } else if (speechRecognitionAvailable()) {
          heard = await listenOnce(code, LISTEN_MS, opts.onInterim, ctl.signal, blockedBy);
        } else {
          blocked = true;
          set("blocked", "No in-app mic in this browser: type, or dictate with Wispr Flow.");
        }
      } finally {
        listening = null;
      }
      if (blocked) return;
      const text = heard?.trim() ?? "";
      if (!text) return set("", ctl.signal.aborted ? "" : "Didn't catch that. Try again, or type.");
      set("", `Heard: "${text}"`);
      await opts.onHeard(text, code, source);
    })();
  });

  return h(
    "div",
    { class: "row" },
    mic,
    status,
    h(
      "label",
      { class: "lang-pick", for: `${opts.id}-lang` },
      icon("languages"),
      h("span", {}, "Mic language"),
      lang,
    ),
  );
}
