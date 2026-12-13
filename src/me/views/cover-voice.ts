import { h, replace } from "../../lib/dom.ts";
import { listenOnce, speechRecognitionAvailable } from "../../voice/webspeech.ts";
import { listenOnceCloud } from "../../voice/cloud.ts";
import { stopSpeaking } from "../../voice/speak.ts";
import type { ViewCtx } from "../ctx.ts";
import { parseRoute } from "../router.ts";

/** How long the mic stays open for an operation or a card. */
const LISTEN_MS = 8000;

/**
 * She is still on the cover screen. The hash says so even while the frame holds a new screen out of the page,
 * where `ctx.el.isConnected` would be false.
 */
export const onCover = (): boolean => parseRoute(location.hash).view === "cover";

/** A step's status line: what it is doing now, read out by screen readers. */
export type Status = { el: HTMLElement; say: (text: string) => void };

export function statusLine(): Status {
  const el = h("p", { class: "sv-status", role: "status" });
  return { el, say: (text) => replace(el, text) };
}

/** Says `prompt`, then listens once; what she said, or null. */
export type Listen = (prompt: string, st: Status) => Promise<string | null>;

/**
 * The cover page's voice: say the question, then listen once in her language, never both at once
 * (code rule 7). A new question closes the mic of the one before. Each phase shows on the step's status line.
 */
export function coverListen(ctx: ViewCtx): Listen {
  const { t } = ctx;
  // P3's own keys go through `tr`; `src/me/views/cover.test.ts` checks them against the p3 dictionary.
  const tr = t;
  let mic: AbortController | null = null;
  return async (prompt, st) => {
    mic?.abort();
    const ctl = new AbortController();
    mic = ctl;
    st.say(t("me.speaking"));
    await ctx.speak(prompt);
    if (ctl.signal.aborted || !onCover()) return null;
    stopSpeaking();
    const heard = await hear(ctx, ctl.signal, (phase) =>
      st.say(phase === "listening" ? tr("p3.voice.listening") : t("me.yesno.processing")),
    );
    if (mic === ctl) mic = null;
    if (ctl.signal.aborted) return null;
    if (heard.noMic || !heard.text) {
      st.say(tr(heard.noMic ? "p3.voice.noMic" : "p3.voice.unclear"));
      return null;
    }
    st.say(t("me.yesno.heard", { text: heard.text }));
    return heard.text;
  };
}

/** Listens once: cloud speech when the server has it (the browser's on failure), else the browser's. */
async function hear(
  ctx: ViewCtx,
  signal: AbortSignal,
  onPhase: (phase: "listening" | "processing") => void,
): Promise<{ text: string | null; noMic: boolean }> {
  let noMic = false;
  const cloud = ctx.cfg.sttProvider === "cloud";
  if (!cloud && !speechRecognitionAvailable()) return { text: null, noMic: true };
  onPhase("listening");
  if (cloud) {
    let failed = false;
    const r = await listenOnceCloud(ctx.lang, LISTEN_MS, {
      mode: "conversation",
      signal,
      onStatus: () => onPhase("processing"),
      onError: () => (failed = true),
      onMicError: () => (noMic = true),
    });
    if (!failed || signal.aborted || noMic) return { text: r?.text.trim() || null, noMic };
    if (!speechRecognitionAvailable()) return { text: null, noMic: true };
    onPhase("listening");
  }
  const text = await listenOnce(ctx.lang, LISTEN_MS, undefined, signal, () => (noMic = true));
  return { text: text?.trim() || null, noMic };
}
