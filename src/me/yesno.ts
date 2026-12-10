import { h, icon, replace } from "../lib/dom.ts";
import { listenOnce, speechRecognitionAvailable } from "../voice/webspeech.ts";
import { listenOnceCloud } from "../voice/cloud.ts";
import { speak, stopSpeaking } from "../voice/speak.ts";
import { parseYesNo } from "../../shared/parse/commands.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import type { Vars } from "../../shared/i18n/t.ts";
import type { AskYesNoOptions, YesNoResult } from "./ctx.ts";

/** How long the mic stays open for one answer. */
const LISTEN_MS = 7000;
/** "I heard: …" stays on screen this long before the answer is taken. */
const HEARD_MS = 900;
/** "Say it again" re-asks at most this many times. */
const MAX_REPEATS = 2;

type T = (key: string, vars?: Vars) => string;
/** listening, heard, unclear and no mic (CH-09.R6.3), plus speaking and idle around them. */
type Phase = "speaking" | "listening" | "processing" | "heard" | "unclear" | "nomic" | "idle";

/**
 * A yes/no question by voice and by tap (CH-09.R6.3). The question is said first; then the mic opens
 * (cloud speech when `/api/config` says so, else the browser's recognition) and `parseYesNo` reads the
 * answer in her language. Two big buttons answer by tap at any time. Nothing is spoken while the mic
 * is open (code rule 7), and the mic closes when the question does.
 */
export function createAskYesNo(cfg: AppConfig) {
  // Cloud speech failed once (limit, outage): the browser's recognition from then on (BUG-033).
  let cloudDown = false;
  const ear = (): "cloud" | "browser" | "none" =>
    cfg.sttProvider === "cloud" && !cloudDown ? "cloud" : speechRecognitionAvailable() ? "browser" : "none";

  return function askYesNo(
    prompt: string,
    lang: LangCode,
    t: T,
    opts: AskYesNoOptions = {},
  ): Promise<YesNoResult> {
    const id = `yn-${Math.random().toString(36).slice(2, 8)}`;
    const mic = h(
      "button",
      { class: "mic", type: "button", "aria-label": t("me.home.voice"), "aria-describedby": `${id}-status` },
      icon("mic"),
    );
    const status = h("p", { class: "mic-label me-status", id: `${id}-status`, role: "status" });
    const yes = h("button", { class: "btn primary xl", type: "button" }, icon("check"), t("me.yesno.yes"));
    const no = h("button", { class: "btn xl", type: "button" }, icon("x"), t("me.yesno.no"));
    const close = h("button", { class: "btn ghost", type: "button" }, t("me.close"));
    const dialog = h(
      "dialog",
      { class: "ask-dialog me-ask", "aria-labelledby": `${id}-q` },
      h(
        "div",
        { class: "dialog-body" },
        opts.title ? h("h2", {}, opts.title) : null,
        h("p", { class: "me-question", id: `${id}-q`, lang: lang.slice(0, 2) }, prompt),
        h("div", { class: "me-ask-mic" }, mic, status),
        h("div", { class: "me-yesno" }, yes, no),
        h("div", { class: "row end" }, close),
      ),
    );
    document.body.append(dialog);
    dialog.showModal();

    let listening: AbortController | null = null;
    let settled = false;
    let repeats = 0;

    const show = (phase: Phase, text = "") => {
      dialog.dataset["phase"] = phase;
      mic.dataset["state"] =
        phase === "listening"
          ? "listening"
          : phase === "processing"
            ? "processing"
            : phase === "nomic"
              ? "blocked"
              : "";
      mic.disabled = phase === "nomic" || phase === "processing";
      replace(status, text);
    };

    return new Promise<YesNoResult>((resolve) => {
      const done = (r: YesNoResult) => {
        if (settled) return;
        settled = true;
        listening?.abort();
        stopSpeaking();
        dialog.close();
        dialog.remove();
        resolve(r);
      };

      const say = async () => {
        show("speaking", t("me.speaking"));
        await speak(prompt, lang, { rate: 0.9 });
      };

      const listen = async (): Promise<void> => {
        if (settled) return;
        stopSpeaking();
        const how = ear();
        if (how === "none") return show("nomic", t("me.yesno.noMic"));
        listening?.abort();
        const ctl = new AbortController();
        listening = ctl;
        let micFailed = false;
        let serviceFailed = false;
        show("listening", t("me.yesno.listening"));
        let heard: string | null = null;
        let english: string | null = null;
        if (how === "cloud") {
          const r = await listenOnceCloud(lang, LISTEN_MS, {
            mode: "conversation",
            signal: ctl.signal,
            onStatus: () => show("processing", t("me.yesno.processing")),
            onError: () => (serviceFailed = true),
            onMicError: () => (micFailed = true),
          });
          heard = r?.text ?? null;
          english = r?.english ?? null;
          if (serviceFailed) {
            cloudDown = true;
            if (ctl.signal.aborted || settled) return;
            if (speechRecognitionAvailable()) return listen();
            return show("nomic", t("me.yesno.noMic"));
          }
        } else {
          heard = await listenOnce(lang, LISTEN_MS, undefined, ctl.signal, () => (micFailed = true));
        }
        if (settled || ctl.signal.aborted) return;
        listening = null;
        if (micFailed) return show("nomic", t("me.yesno.noMic"));
        const said = heard?.trim() ?? "";
        const answer = said ? (parseYesNo(said) ?? (english ? parseYesNo(english) : null)) : null;
        if (answer === "repeat" && repeats < MAX_REPEATS) {
          repeats++;
          await say();
          return listen();
        }
        if (answer === "yes" || answer === "no") {
          show("heard", t("me.yesno.heard", { text: said }));
          (answer === "yes" ? yes : no).setAttribute("aria-pressed", "true");
          setTimeout(() => done({ answer, method: "voice", heard: said }), HEARD_MS);
          return;
        }
        show(
          "unclear",
          [said ? t("me.yesno.heard", { text: said }) : "", t("me.yesno.unclear")].join(" ").trim(),
        );
      };

      yes.addEventListener("click", () => done({ answer: "yes", method: "tap", heard: null }));
      no.addEventListener("click", () => done({ answer: "no", method: "tap", heard: null }));
      close.addEventListener("click", () => done({ answer: null, method: "tap", heard: null }));
      // Esc closes a modal dialog: that is "no answer".
      dialog.addEventListener("cancel", (e) => {
        e.preventDefault();
        done({ answer: null, method: "tap", heard: null });
      });
      mic.addEventListener("click", () => {
        if (listening) {
          listening.abort(); // a second tap stops listening
          listening = null;
          show("idle");
          return;
        }
        void listen();
      });

      void (async () => {
        if (opts.speak !== false) await say();
        // A tap on the mic while the question was said has already opened it.
        if (!listening && !settled) await listen();
      })();
    });
  };
}
