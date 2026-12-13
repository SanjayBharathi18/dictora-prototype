import { AI_TIMEOUT_MS } from "../../lib/api.ts";
import { h, icon, replace, type IconName } from "../../lib/dom.ts";
import { reducedMotion, words } from "../../lib/ui.ts";
import { listenOnce, speechRecognitionAvailable } from "../../voice/webspeech.ts";
import { listenOnceCloud } from "../../voice/cloud.ts";
import { mayAutoSpeak, stopSpeaking } from "../../voice/speak.ts";
import { detectEmergency } from "../../../shared/patient/emergency.ts";
import type {
  AskReply,
  EmergencyKind,
  RepliesResponse,
  ThreadMessage,
  ThreadResponse,
} from "../../../shared/schemas/patient.ts";
import type { Today } from "../../../shared/schemas/platform.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import {
  bodyOf,
  educationSource,
  latestOffer,
  nextMedicine,
  openOffer,
  quickYesNo,
  repliedTo,
  shown,
  sourceLines,
  splitHeadline,
  spokenOf,
  suggestions,
  toneOf,
  tpOf,
  unseenReplies,
  type Tone,
} from "./talk-text.ts";

/** How long the mic stays open for one question. */
const LISTEN_MS = 12_000;
/** Bars in each half of the voice line. */
const BARS = 14;
/** A new answer's words arrive one by one, 32 ms apart, and all of them within this long. */
const REVEAL_MS = 1400;

/** The voice band's four faces. */
type Face = "idle" | "listening" | "thinking" | "speaking";

/** One half of the voice line. */
function waveEl(): HTMLElement {
  return h(
    "div",
    { class: "ask-wave", "aria-hidden": "true" },
    Array.from({ length: BARS }, (_, k) => h("i", { style: `--k:${k}` })),
  );
}

/**
 * The voice line: while she speaks its bars follow her voice (the cloud mic's level, else a calm stand-in);
 * thinking and speaking are CSS (`.think`, `.speak`).
 */
function voiceLine(halves: HTMLElement[]) {
  const bars = halves.flatMap((half) => [...half.querySelectorAll<HTMLElement>("i")]);
  const t0 = performance.now();
  let raf = 0;
  let level = 0;
  let levelAt = -1;
  const tick = (now: number) => {
    if (!halves[0]?.isConnected) return still();
    const t = (now - t0) / 1000;
    const live = levelAt >= 0 && now - levelAt < 400;
    const env = live
      ? 0.15 + 0.85 * level
      : 0.3 + 0.7 * Math.abs(Math.sin(t * 1.7 + Math.sin(t * 0.6) * 2.2));
    bars.forEach((b, k) => {
      const n = Math.abs(Math.sin(k * 0.92 + t * 9.3) * Math.cos(k * 0.37 - t * 5.1));
      b.style.height = `${(4 + env * n * 36).toFixed(1)}px`;
    });
    raf = requestAnimationFrame(tick);
  };
  function still() {
    cancelAnimationFrame(raf);
    raf = 0;
    levelAt = -1;
    for (const b of bars) b.style.height = "";
  }
  return {
    face(face: Face) {
      still();
      for (const half of halves) {
        half.classList.toggle("on", face === "listening");
        half.classList.toggle("think", face === "thinking");
        half.classList.toggle("speak", face === "speaking");
      }
      if (face === "listening" && !reducedMotion()) raf = requestAnimationFrame(tick);
    },
    level(v: number) {
      level = Math.max(0, Math.min(1, v));
      levelAt = performance.now();
    },
    stop: still,
  };
}

/**
 * `#/talk` (P2), the Ask: the thread above, the navy voice band below. She asks by voice
 * (the mic between the two halves of the voice line), by a suggestion, or typed (Wispr Flow works in the
 * box). Her questions sit on the right; Dictora's answers on the left, each with its source on show and the
 * quoted lines under "Where this came from". An emergency gets the fixed 108 card at once, by the same rules
 * the server runs; a treatment question goes to her doctor; a general one is searched only after
 * her yes. Nothing is spoken while the mic is open.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const tp = tpOf(ctx.t);
  const { lang } = ctx;
  const tag = lang.slice(0, 2);
  const base = `/me/patients/${encodeURIComponent(ctx.patient.patientId)}`;
  const q = `?lang=${encodeURIComponent(lang)}`;
  const [data, today] = await Promise.all([
    ctx.api<ThreadResponse>("GET", `${base}/thread${q}`),
    ctx.api<Today>("GET", `${base}/today`).catch(() => null),
  ]);

  let face: Face = "idle";
  let listening: AbortController | null = null;
  let busy = false;
  let cloudDown = false;
  let settled = false;
  /** Each message's element, kept so that a source she opened stays open when the thread grows. */
  const els = new Map<string, HTMLElement>();
  /** Her question and the reply's place while it is on its way. */
  let pending: HTMLElement[] = [];
  let heardEl: HTMLElement | null = null;

  const ear = (): "cloud" | "browser" | "none" =>
    ctx.cfg.sttProvider === "cloud" && !cloudDown
      ? "cloud"
      : speechRecognitionAvailable()
        ? "browser"
        : "none";

  // ── the band: the state line, the suggestions, the mic between the two halves of the voice line, the box ──
  const status = h("span", { class: "ask-status" });
  const retry = h(
    "button",
    { class: "btn sm ask-retry", type: "button", hidden: true },
    icon("reset"),
    tp("talk.retry"),
  );
  const vstate = h("div", { class: "ask-vstate", id: "talk-status", role: "status" }, status);
  const swap = h("span", { class: "ask-swap" }, icon("mic", { fill: true }), icon("stop", { fill: true }));
  const mic = h(
    "button",
    {
      class: "mic ask-mic",
      type: "button",
      "data-face": "idle",
      "aria-label": tp("talk.mic"),
      "aria-describedby": "talk-status",
    },
    swap,
  );
  const halves = [waveEl(), waveEl()];
  const wave = voiceLine(halves);
  const box = h("textarea", {
    id: "talk-question",
    class: "ask-box",
    rows: 1,
    placeholder: tp("talk.placeholder"),
    autocomplete: "off",
    enterkeyhint: "send",
    lang: tag,
  });
  const send = h(
    "button",
    {
      class: "ask-send",
      type: "submit",
      disabled: true,
      "aria-label": tp("talk.send"),
      title: tp("talk.send"),
    },
    icon("send", { fill: true }),
  );
  const syncSend = () => {
    send.disabled = !box.value.trim() || busy;
  };
  box.addEventListener("input", syncSend);
  const chips = h(
    "div",
    { class: "ask-chips" },
    suggestions(tp, today ? nextMedicine(today.doses) : null).map((text) =>
      h(
        "button",
        { class: "ask-chip", type: "button", lang: tag, onclick: () => void ask(text, "typed") },
        text,
      ),
    ),
  );
  const band = h(
    "form",
    { class: "ask-band", "aria-label": tp("talk.askLabel") },
    h("div", { class: "ask-state" }, vstate, retry),
    chips,
    h("div", { class: "ask-row" }, halves[0], mic, halves[1]),
    h(
      "div",
      { class: "ask-type" },
      h("label", { class: "visually-hidden", for: "talk-question" }, tp("talk.askLabel")),
      box,
      send,
    ),
  );

  const setFace = (f: Face, text?: string, again?: () => void) => {
    face = f;
    const blocked = ear() === "none";
    mic.dataset["face"] = f;
    mic.disabled = blocked && f === "idle";
    // Thinking: a tap does nothing until the answer is in.
    mic.toggleAttribute("aria-disabled", f === "thinking");
    swap.classList.toggle("on", f === "listening" || f === "speaking");
    mic.setAttribute(
      "aria-label",
      f === "listening" || f === "speaking" ? ctx.t("me.home.stop") : tp("talk.mic"),
    );
    wave.face(f);
    const said =
      text ??
      (f === "listening"
        ? tp("talk.listening")
        : f === "thinking"
          ? tp("talk.thinking")
          : f === "speaking"
            ? ctx.t("me.speaking")
            : blocked
              ? tp("talk.noMic")
              : tp("talk.hint"));
    // Listening and speaking are said in white (with the speaker before "Speaking…"); thinking shimmers.
    replace(
      vstate,
      f === "speaking" && !text ? icon("volume") : null,
      h(
        f === "listening" || (f === "speaking" && !text) ? "b" : "span",
        { class: f === "thinking" && !text ? "ask-status shimmer" : "ask-status" },
        said,
      ),
    );
    retry.hidden = !again;
    retry.onclick = again ? () => again() : null;
    syncSend();
  };

  /** Says `text` in her language; the band shows it, and the mic stops it. Never while the mic is open. */
  const say = async (text: string) => {
    if (listening || !text.trim()) return;
    setFace("speaking");
    const r = await ctx.speak(text);
    if (face !== "speaking" || !band.isConnected) return;
    if (r.blocked) setFace("idle", ctx.t("me.soundBlocked"));
    else if (!r.spoken && !r.stopped) setFace("idle", ctx.t("me.noVoice"));
    else setFace("idle");
  };

  // ── the thread ──
  const thread = h("section", { class: "ask-thread", role: "log", "aria-label": tp("talk.title") });
  const welcome = h("div", { class: "ask-bubble it" }, h("p", {}, tp("talk.intro")));

  /** The text of a message: one paragraph a line; a new answer's words arrive one by one. */
  const textOf = (text: string, reveal: boolean): HTMLElement[] => {
    const lines = text.split("\n").filter((l) => l.trim());
    if (!reveal || reducedMotion()) return lines.map((line) => h("p", {}, line));
    const count = text.split(/\s+/).length;
    const gap = Math.min(32, REVEAL_MS / Math.max(count, 1));
    let start = 0;
    return lines.map((line) => {
      // The reveal (components.css `.reveal .wd`), the lines continuing one count.
      const p = h("p", { class: "reveal" }, words(line, start, gap));
      start += line.split(" ").length;
      return p;
    });
  };
  const listen = (m: ThreadMessage) =>
    h(
      "button",
      {
        class: "btn ghost sm ask-listen",
        type: "button",
        onclick: () => void say(spokenOf(m, lang, tp("say.inEnglish"))),
      },
      icon("volume"),
      tp("talk.play"),
    );
  /** The source line every answer keeps on show: "From your record: …". */
  const srcLine = (ico: IconName, label: string, source: string | null) =>
    h("p", { class: "src" }, icon(ico), h("span", {}, source ? `${label}: ${source}` : label));

  const srcOf = (m: ThreadMessage, tone: Tone): HTMLElement => {
    if (tone === "record")
      return srcLine("file", tp("talk.fromRecord"), sourceLines(m.sources, lang)[0]?.label ?? null);
    if (tone === "forwarded" && m.doctor)
      return srcLine("send", tp("talk.sentTo", { doctor: m.doctor.name }), null);
    if (tone === "general")
      return srcLine("info", tp("talk.general"), m.mode === "saved" ? tp("talk.savedCopy") : null);
    return srcLine("shield", tp("talk.fixed"), null);
  };

  /** "Where this came from": the quoted lines of her record, or the trusted site, and how the answer was made. */
  const whereOf = (m: ThreadMessage, tone: Tone): HTMLElement | null => {
    const quotes = sourceLines(m.sources, lang);
    const edu = educationSource(m.sources);
    if (!quotes.length && !edu) return null;
    return h(
      "details",
      { class: "ask-where" },
      h("summary", {}, tone === "forwarded" ? tp("talk.sentWith") : tp("talk.where")),
      h(
        "div",
        { class: "ask-where-in" },
        quotes.map((s) => {
          // One quote under a record answer: its label is on the source line already.
          const label = tone === "record" && quotes.length === 1 ? null : s.label;
          return h(
            "figure",
            {},
            h("blockquote", { class: "mono", lang: "en" }, s.quote),
            label || s.notChecked
              ? h(
                  "figcaption",
                  {},
                  label,
                  s.notChecked ? h("span", { class: "ask-unchecked" }, ` ${tp("talk.notChecked")}`) : null,
                )
              : null,
          );
        }),
        edu
          ? h(
              "p",
              { class: "ask-edu" },
              h("a", { href: edu.url, target: "_blank", rel: "noopener" }, edu.title),
              ` ${edu.source}, `,
              h("span", { class: "mono" }, edu.retrieved),
            )
          : null,
        tone === "record" || tone === "general"
          ? h(
              "p",
              {},
              h(
                "span",
                { class: m.mode === "live" ? "badge ai" : "badge" },
                ctx.t(m.mode === "live" ? "me.badge.live" : "me.badge.rules"),
              ),
            )
          : null,
      ),
    );
  };

  const offerOf = (m: ThreadMessage): HTMLElement | null => {
    const offer = m.kind === "answer" ? openOffer(data.messages, m) : null;
    if (offer === "education")
      return h(
        "div",
        { class: "ask-offer" },
        h(
          "button",
          { class: "btn sm", type: "button", onclick: () => void answerOffer(m, "education", true, "tap") },
          icon("check"),
          tp("talk.searchYes"),
        ),
        h(
          "button",
          {
            class: "btn ghost sm",
            type: "button",
            onclick: () => void answerOffer(m, "education", false, "tap"),
          },
          tp("talk.searchNo"),
        ),
      );
    if (offer === "forward")
      return h(
        "div",
        { class: "ask-offer" },
        h(
          "button",
          { class: "btn sm", type: "button", onclick: () => void answerOffer(m, "forward", true, "tap") },
          icon("stethoscope"),
          tp("talk.askDoctor"),
        ),
      );
    return null;
  };

  /** The fixed 108 card: the headline, the rest, Call 108, its source. */
  const emergencyEl = (m: ThreadMessage): HTMLElement => {
    const body = bodyOf(m, lang);
    const { head, rest } = splitHeadline(body.text);
    return h(
      "article",
      { class: "ask-emer", "data-kind": "answer", "data-tone": "emergency", lang: body.lang.slice(0, 2) },
      h("b", {}, icon("siren", { fill: true }), h("span", {}, head)),
      rest ? rest.split("\n").map((line) => h("p", {}, line)) : null,
      h("a", { class: "btn lg block", href: "tel:108" }, icon("phone"), tp("emergency.call")),
      m.emergency === "self_harm"
        ? h("a", { class: "btn lg block", href: "tel:14416" }, icon("phone"), tp("emergency.teleManas"))
        : null,
      srcLine("shield", tp("talk.fixed"), null),
    );
  };

  /** Her question, quoted at the top of the doctor's reply: the reply may come long after it. */
  const quoteOf = (m: ThreadMessage): HTMLElement | null => {
    const question = repliedTo(data.messages, m);
    return question
      ? h("blockquote", { class: "ask-quote", lang: question.lang.slice(0, 2) }, question.text)
      : null;
  };

  const buildEl = (m: ThreadMessage, reveal: boolean): HTMLElement => {
    const tone = toneOf(m);
    const body = bodyOf(m, lang);
    if (m.kind === "question") {
      const by = m.by && !m.by.self;
      return h(
        "article",
        { class: "ask-bubble me", "data-kind": "question", "data-tone": tone, lang: body.lang.slice(0, 2) },
        textOf(body.text, false),
        by
          ? h(
              "p",
              { class: "ask-by" },
              tp("talk.askedBy", { who: m.by?.relation ? ctx.t(`me.relation.${m.by.relation}`) : "" }),
            )
          : null,
      );
    }
    if (tone === "emergency") return emergencyEl(m);
    const isReply = tone === "reply";
    return h(
      "article",
      { class: `ask-bubble it${isReply ? " reply" : ""}`, "data-kind": m.kind, "data-tone": tone },
      isReply && m.doctor
        ? h("p", { class: "ask-from" }, icon("stethoscope"), tp("talk.replied", { doctor: m.doctor.name }))
        : null,
      isReply ? quoteOf(m) : null,
      h("div", { class: "ask-text", lang: body.lang.slice(0, 2) }, textOf(body.text, reveal)),
      body.englishNote ? h("p", { class: "ask-note" }, tp("talk.englishOnly")) : null,
      isReply ? null : srcOf(m, tone),
      isReply ? null : whereOf(m, tone),
      offerOf(m),
      listen(m),
    );
  };

  const messageEl = (m: ThreadMessage): HTMLElement => {
    const kept = els.get(m.id);
    if (kept) return kept;
    const el = buildEl(m, settled && m.kind === "answer");
    if (settled) el.classList.add("enter");
    els.set(m.id, el);
    return el;
  };

  const drawThread = () => {
    heardEl = null;
    replace(thread, welcome, shown(data.messages).map(messageEl), pending);
  };
  const toEnd = (smooth: boolean) =>
    thread.lastElementChild?.scrollIntoView?.({
      block: "end",
      behavior: smooth && !reducedMotion() ? "smooth" : "auto",
    });

  const pendingQuestion = (text: string) =>
    h(
      "article",
      { class: "ask-bubble me enter", "data-kind": "question", "data-pending": "", lang: tag },
      text,
    );
  const skeleton = () =>
    h(
      "div",
      { class: "ask-bubble it enter", "data-pending": "", "aria-hidden": "true" },
      h("div", { class: "ask-skel" }, h("i"), h("i"), h("i")),
    );
  /** The server's own emergency reply, built here from the same fixed phrases before any network. */
  const localEmergency = (kind: EmergencyKind): ThreadMessage => {
    const harm = kind === "self_harm";
    const keys = harm ? ["p2.say.emergency", "p2.say.selfHarm"] : ["p2.say.emergency"];
    return {
      id: "local-emergency",
      kind: "answer",
      parentId: null,
      at: new Date().toISOString(),
      lang,
      text: [tp("say.emergency"), harm ? tp("say.selfHarm") : ""].filter(Boolean).join("\n"),
      english: null,
      translated: null,
      backTranslation: null,
      intent: "emergency",
      mode: "fixed",
      status: null,
      sources: keys.map((key) => ({ type: "phrase" as const, key })),
      answerKind: "emergency",
      emergency: kind,
      doctor: null,
      by: null,
      seen: false,
      demo: false,
    };
  };

  /** What she has said so far, in her bubble, while the browser's recognition is still listening. */
  const showHeard = (text: string) => {
    if (!text.trim()) return;
    if (!heardEl) {
      heardEl = pendingQuestion(text);
      thread.append(heardEl);
    } else replace(heardEl, text);
    toEnd(true);
  };
  const dropHeard = () => {
    heardEl?.remove();
    heardEl = null;
  };

  /** Adds the server's rows and says the first answer. An emergency is always said (unless said already). */
  const took = (added: ThreadMessage[], said = false) => {
    data.messages.push(...added);
    drawThread();
    toEnd(true);
    const first = added.find((m) => m.kind === "answer");
    if (first && !said && (first.answerKind === "emergency" || mayAutoSpeak()))
      void say(spokenOf(first, lang, tp("say.inEnglish")));
    else setFace("idle");
  };

  const ask = async (text: string, method: "voice" | "typed", heardEnglish: string | null = null) => {
    if (busy || face === "listening") return;
    const offer = latestOffer(data.messages);
    const yn = offer ? quickYesNo(text) : null;
    if (offer && yn) {
      box.value = "";
      return answerOffer(offer.answer, offer.kind, yn === "yes", method === "voice" ? "voice" : "tap");
    }
    busy = true;
    stopSpeaking();
    // Rules first: the 108 card shows and is said now, whatever the network does.
    const hit = detectEmergency(text) ?? (heardEnglish ? detectEmergency(heardEnglish) : null);
    const local = hit ? localEmergency(hit.kind) : null;
    const card = local ? emergencyEl(local) : null;
    card?.classList.add("enter");
    pending = [pendingQuestion(text), card ?? skeleton()];
    box.value = "";
    drawThread();
    toEnd(true);
    setFace("thinking");
    if (local) {
      navigator.vibrate?.(10);
      void say(local.text);
    }
    try {
      const res = await ctx.api<AskReply>(
        "POST",
        `${base}/ask${q}`,
        { text, method, heardEnglish },
        { timeoutMs: AI_TIMEOUT_MS },
      );
      pending = [];
      busy = false;
      took([res.question, ...res.replies], Boolean(local));
    } catch (err) {
      busy = false;
      // The 108 card stays; anything else gives her question back to send again.
      if (!local) {
        pending = [];
        box.value = text;
      }
      drawThread();
      setFace("idle", `${tp("talk.error")} ${errorText(err, ctx.t)}`, () => {
        if (local) pending = [];
        box.value = "";
        void ask(text, method, heardEnglish);
      });
    }
  };

  /** Her yes or no to an offer: search trusted sites, or send the question to her doctor. */
  const answerOffer = async (
    answer: ThreadMessage,
    kind: "education" | "forward",
    yes: boolean,
    method: "voice" | "tap",
  ) => {
    const question = data.messages.find((m) => m.id === answer.parentId);
    if (kind === "forward" && !yes) {
      // Nothing to send: the offer closes here and the question stays hers.
      if (question) question.status = "kept";
      els.delete(answer.id);
      drawThread();
      return setFace("idle");
    }
    if (busy) return;
    busy = true;
    stopSpeaking();
    const qid = encodeURIComponent(answer.parentId ?? "");
    pending = [skeleton()];
    drawThread();
    toEnd(true);
    setFace("thinking");
    try {
      const res = await ctx.api<RepliesResponse>(
        "POST",
        `${base}/thread/${qid}/${kind === "education" ? "education" : "forward"}${q}`,
        kind === "education" ? { yes, method } : {},
        { timeoutMs: AI_TIMEOUT_MS },
      );
      pending = [];
      busy = false;
      if (question) question.status = "answered";
      els.delete(answer.id);
      took(res.replies);
    } catch (err) {
      busy = false;
      pending = [];
      drawThread();
      setFace(
        "idle",
        `${tp("talk.error")} ${errorText(err, ctx.t)}`,
        () => void answerOffer(answer, kind, yes, method),
      );
    }
  };

  /** One answer from the mic: cloud speech when the server has it (with its English), else the browser's. */
  const hear = async (): Promise<{
    text: string | null;
    english: string | null;
    noMic: boolean;
    stopped: boolean;
  }> => {
    stopSpeaking();
    const how = ear();
    if (how === "none") return { text: null, english: null, noMic: true, stopped: false };
    listening?.abort();
    const ctl = new AbortController();
    listening = ctl;
    setFace("listening");
    let micFailed = false;
    let failed = false;
    let text: string | null;
    let english: string | null = null;
    try {
      if (how === "cloud") {
        const r = await listenOnceCloud(lang, LISTEN_MS, {
          mode: "dictation",
          signal: ctl.signal,
          onLevel: (v) => wave.level(v),
          onStatus: () => setFace("thinking"),
          onError: () => (failed = true),
          onMicError: () => (micFailed = true),
        });
        text = r?.text ?? null;
        english = r?.english ?? null;
        if (failed && !ctl.signal.aborted) {
          // The speech service failed: the browser's recognition takes over.
          cloudDown = true;
          if (speechRecognitionAvailable()) {
            listening = null;
            return hear();
          }
        }
      } else {
        text = await listenOnce(lang, LISTEN_MS, showHeard, ctl.signal, () => (micFailed = true));
      }
    } finally {
      if (listening === ctl) listening = null;
    }
    return {
      text: text?.trim() || null,
      english: english?.trim() || null,
      noMic: micFailed,
      stopped: ctl.signal.aborted,
    };
  };

  const askByVoice = async () => {
    const r = await hear();
    dropHeard();
    if (!band.isConnected) return;
    if (r.stopped) return setFace("idle");
    if (r.noMic) return setFace("idle", tp("talk.noMic"));
    if (!r.text) return setFace("idle", tp("talk.unclear"), () => void askByVoice());
    await ask(r.text, "voice", r.english);
  };

  mic.addEventListener("click", () => {
    if (face === "listening") return listening?.abort();
    if (face === "speaking") {
      stopSpeaking();
      return setFace("idle");
    }
    if (face === "idle" && !busy) void askByVoice();
  });
  band.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = box.value.trim();
    if (text) void ask(text, "typed");
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      band.requestSubmit();
    }
  });

  // ── draw ──
  drawThread();
  setFace("idle");
  const root = h(
    "div",
    { class: "sv ask" },
    // The title stays in the top bar; the heading is for screen readers, and its header
    // takes no row (me-services.css), so the banner the frame puts after it opens the screen.
    h("header", { class: "sv-head" }, h("h1", { class: "visually-hidden" }, ctx.t("me.tile.talk"))),
    thread,
    band,
  );
  replace(ctx.el, root);
  // The band is docked at the foot: the page keeps its height free under the thread (me-services.css).
  new ResizeObserver(() =>
    document.documentElement.style.setProperty("--ask-band", `${band.offsetHeight}px`),
  ).observe(band);
  window.addEventListener(
    "hashchange",
    () => {
      listening?.abort();
      wave.stop();
    },
    { once: true },
  );

  // Her doctors' new replies: brought into view, marked seen, and announced.
  const fresh = unseenReplies(data.messages);
  for (const r of fresh)
    void ctx.api("POST", `${base}/thread/${encodeURIComponent(r.id)}/seen${q}`).catch(() => undefined);
  const firstFresh = fresh[0] ? els.get(fresh[0].id) : null;
  // The frame shows the screen once it has drawn, and sets the page's scroll: land on the latest exchange
  // (or the new reply) after that.
  let frames = 90;
  const land = () => {
    if (!root.isConnected) return;
    if (!root.closest("main")) return void (frames-- > 0 && requestAnimationFrame(land));
    requestAnimationFrame(() => {
      if (firstFresh) firstFresh.scrollIntoView?.({ block: "center" });
      else toEnd(false);
    });
  };
  land();
  settled = true;
  if (fresh.length && mayAutoSpeak())
    void say(fresh.map((r) => tp("talk.replied", { doctor: r.doctor?.name ?? "" })).join(". "));
}
