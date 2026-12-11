import { h, icon, replace } from "../../lib/dom.ts";
import { listenOnce, speechRecognitionAvailable } from "../../voice/webspeech.ts";
import { listenOnceCloud } from "../../voice/cloud.ts";
import { speak, stopSpeaking } from "../../voice/speak.ts";
import { parseFeeling } from "../../../shared/patient/feeling.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type {
  AskReply,
  Feeling,
  RepliesResponse,
  ThreadMessage,
  ThreadResponse,
} from "../../../shared/schemas/patient.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import {
  bodyOf,
  educationSource,
  openOffer,
  shown,
  sourceLines,
  spokenOf,
  toneOf,
  tpOf,
  unseenReplies,
} from "./talk-text.ts";

/** How long the mic stays open for one question. */
const LISTEN_MS = 12_000;
const FEELINGS: Feeling[] = ["better", "same", "worse"];

/** The browser lets a page speak only after a tap on it (BUG-037). */
function mayAutoSpeak(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : false;
}

/**
 * `#/talk` (CH-12): she asks about her own record and medicines by voice or typing (Wispr Flow works in the
 * box). Emergencies get the fixed 108 reply; treatment questions go to her doctor; general questions are
 * searched only after her yes. Her doctors' new replies come first, then the daily feeling, the ask box and
 * the conversation. Every answer shows its sources; nothing is spoken while the mic is open.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const tp = tpOf(ctx.t);
  const lang: LangCode = ctx.lang;
  const pid = encodeURIComponent(ctx.patient.patientId);
  const base = `/me/patients/${pid}`;
  const q = `?lang=${encodeURIComponent(lang)}`;
  const data = await ctx.api<ThreadResponse>("GET", `${base}/thread${q}`);
  let cloudDown = false;
  let listening: AbortController | null = null;

  const say = (text: string) => {
    if (!listening && text.trim()) void speak(text, lang, { rate: 0.9 });
  };
  const playButton = (text: string) =>
    h(
      "button",
      { class: "btn ghost sm", type: "button", onclick: () => void speak(text, lang, { rate: 0.9 }) },
      icon("volume"),
      tp("talk.play"),
    );

  // ── her doctors' new replies ──
  const replies = h("section", { "aria-label": tp("talk.replied", { doctor: "" }).trim() });
  const fresh = unseenReplies(data.messages);
  for (const r of fresh) {
    const body = bodyOf(r, lang);
    replies.append(
      h(
        "div",
        { class: "card stack" },
        h(
          "p",
          {},
          h(
            "span",
            { class: "chip verified" },
            icon("stethoscope"),
            tp("talk.replied", { doctor: r.doctor?.name ?? "" }),
          ),
        ),
        h("p", { class: "me-what", lang: body.lang.slice(0, 2) }, body.text),
        body.englishNote ? h("p", { class: "muted" }, tp("talk.englishOnly")) : null,
        h("div", { class: "row" }, playButton(body.text)),
      ),
    );
    void ctx.api("POST", `${base}/thread/${encodeURIComponent(r.id)}/seen${q}`).catch(() => undefined);
  }
  if (fresh.length && mayAutoSpeak())
    say(fresh.map((r) => tp("talk.replied", { doctor: r.doctor?.name ?? "" })).join(". "));

  // ── the daily feeling ──
  const feelingCard = h("section", { class: "card stack", "aria-labelledby": "talk-feeling-q" });
  const drawFeeling = () => {
    const question = tp(`feeling.ask.${data.feeling.ask}`);
    const buttons = FEELINGS.map((f) =>
      h(
        "button",
        {
          class: `btn lg${data.feeling.today === f ? " primary" : ""}`,
          type: "button",
          "aria-pressed": data.feeling.today === f ? "true" : "false",
          onclick: () => void saveFeeling(f, "tap"),
        },
        tp(`feeling.${f}`),
      ),
    );
    const mic = h(
      "button",
      {
        class: "btn ghost lg",
        type: "button",
        "aria-label": tp("talk.mic"),
        onclick: () => void feelingByVoice(),
      },
      icon("mic"),
    );
    replace(
      feelingCard,
      h("h2", { id: "talk-feeling-q" }, icon("heart"), " ", question),
      h("div", { class: "row" }, ...buttons, mic),
      data.feeling.today
        ? h("p", { class: "muted" }, tp("feeling.today", { feeling: tp(`feeling.${data.feeling.today}`) }))
        : null,
    );
  };
  const saveFeeling = async (feeling: Feeling, method: "voice" | "tap") => {
    try {
      await ctx.api("POST", `${base}/feelings${q}`, { feeling, method });
      data.feeling.today = feeling;
      drawFeeling();
    } catch (err) {
      setStatus(errorText(err, ctx.t));
    }
  };

  // ── the ask box ──
  const box = h("textarea", {
    id: "talk-question",
    rows: 2,
    placeholder: tp("talk.placeholder"),
    autocomplete: "off",
    lang: lang.slice(0, 2),
  });
  const status = h("p", { class: "mic-label", role: "status", id: "talk-status" });
  const retry = h(
    "button",
    { class: "btn sm", type: "button", hidden: true },
    icon("reset"),
    tp("talk.retry"),
  );
  const setStatus = (text: string, again?: () => void) => {
    replace(status, text);
    retry.hidden = !again;
    retry.onclick = again ? () => again() : null;
  };
  const mic = h(
    "button",
    {
      class: "mic",
      type: "button",
      "aria-label": tp("talk.mic"),
      "aria-describedby": "talk-status",
      onclick: () => void askByVoice(),
    },
    icon("mic"),
  );
  const send = h("button", { class: "btn primary lg", type: "submit" }, icon("send"), tp("talk.send"));
  const form = h(
    "form",
    { class: "card stack", "aria-label": tp("talk.askLabel") },
    h("label", { for: "talk-question" }, h("strong", {}, tp("talk.askLabel"))),
    box,
    h("div", { class: "row between" }, h("div", { class: "row" }, mic, status, retry), send),
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = box.value.trim();
    if (text) void ask(text, "typed");
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  /** One answer from the mic: cloud speech when the server has it (with its English), else the browser's. */
  const hear = async (): Promise<{ text: string | null; english: string | null; noMic: boolean }> => {
    stopSpeaking();
    const ear =
      ctx.cfg.sttProvider === "cloud" && !cloudDown
        ? "cloud"
        : speechRecognitionAvailable()
          ? "browser"
          : "none";
    if (ear === "none") return { text: null, english: null, noMic: true };
    listening?.abort();
    const ctl = new AbortController();
    listening = ctl;
    mic.dataset["state"] = "listening";
    setStatus(tp("talk.listening"));
    let micFailed = false;
    let failed = false;
    let text: string | null = null;
    let english: string | null = null;
    try {
      if (ear === "cloud") {
        const r = await listenOnceCloud(lang, LISTEN_MS, {
          mode: "dictation",
          signal: ctl.signal,
          onStatus: () => {
            mic.dataset["state"] = "processing";
            setStatus(tp("talk.thinking"));
          },
          onError: () => (failed = true),
          onMicError: () => (micFailed = true),
        });
        text = r?.text ?? null;
        english = r?.english ?? null;
        if (failed) {
          cloudDown = true;
          if (speechRecognitionAvailable()) {
            listening = null;
            return hear();
          }
        }
      } else {
        text = await listenOnce(
          lang,
          LISTEN_MS,
          (interim) => (box.value = interim),
          ctl.signal,
          () => (micFailed = true),
        );
      }
    } finally {
      mic.dataset["state"] = "";
      if (listening === ctl) listening = null;
    }
    return { text: text?.trim() || null, english: english?.trim() || null, noMic: micFailed };
  };

  const askByVoice = async () => {
    const r = await hear();
    if (r.noMic) return setStatus(tp("talk.noMic"));
    if (!r.text) return setStatus(tp("talk.unclear"), () => void askByVoice());
    box.value = r.text;
    setStatus(tp("talk.heard", { text: r.text }));
    await ask(r.text, "voice", r.english);
  };

  const feelingByVoice = async () => {
    const r = await hear();
    if (r.noMic) return setStatus(tp("talk.noMic"));
    const f = r.text ? (parseFeeling(r.text) ?? (r.english ? parseFeeling(r.english) : null)) : null;
    if (!f) return setStatus(tp("talk.unclear"), () => void feelingByVoice());
    setStatus(tp("talk.heard", { text: r.text ?? "" }));
    await saveFeeling(f, "voice");
  };

  /** Adds the server's replies, draws them, and says the first. An emergency is always said. */
  const took = (added: ThreadMessage[]) => {
    data.messages.push(...added);
    drawThread();
    const first = added.find((m) => m.kind === "answer");
    if (first && (first.answerKind === "emergency" || mayAutoSpeak()))
      say(spokenOf(first, lang, tp("say.inEnglish")));
  };

  const ask = async (text: string, method: "voice" | "typed", heardEnglish: string | null = null) => {
    send.disabled = true;
    setStatus(tp("talk.thinking"));
    try {
      const res = await ctx.api<AskReply>("POST", `${base}/ask${q}`, { text, method, heardEnglish });
      box.value = "";
      setStatus("");
      took([res.question, ...res.replies]);
    } catch (err) {
      setStatus(`${tp("talk.error")} ${errorText(err, ctx.t)}`, () => void ask(text, method, heardEnglish));
    } finally {
      send.disabled = false;
    }
  };

  const follow = async (path: string, body: unknown) => {
    setStatus(tp("talk.thinking"));
    try {
      const res = await ctx.api<RepliesResponse>("POST", `${base}/thread/${path}${q}`, body);
      setStatus("");
      took(res.replies);
    } catch (err) {
      setStatus(`${tp("talk.error")} ${errorText(err, ctx.t)}`, () => void follow(path, body));
    }
  };

  // ── the conversation ──
  const list = h("section", { class: "stack", role: "log", "aria-label": tp("talk.title") });
  const messageEl = (m: ThreadMessage): HTMLElement => {
    const tone = toneOf(m);
    const body = bodyOf(m, lang);
    const chips: (HTMLElement | null)[] = [];
    if (tone === "record") {
      chips.push(h("span", { class: "chip done" }, icon("file"), tp("talk.fromRecord")));
      chips.push(
        h(
          "span",
          { class: `badge ${m.mode === "live" ? "live" : "rules"}` },
          ctx.t(m.mode === "live" ? "me.badge.live" : "me.badge.rules"),
        ),
      );
    }
    if (tone === "forwarded" && m.doctor)
      chips.push(
        h("span", { class: "chip warn" }, icon("send"), tp("talk.sentTo", { doctor: m.doctor.name })),
      );
    if (tone === "general") {
      chips.push(h("span", { class: "chip info" }, icon("info"), tp("talk.general")));
      if (m.mode === "saved") chips.push(h("span", { class: "chip" }, tp("talk.savedCopy")));
    }
    if (tone === "reply" && m.doctor)
      chips.push(
        h(
          "span",
          { class: "chip verified" },
          icon("stethoscope"),
          tp("talk.replied", { doctor: m.doctor.name }),
        ),
      );
    if (m.demo) chips.push(h("span", { class: "badge scripted" }, ctx.t("me.badge.demo")));
    if (m.kind === "question" && m.by && !m.by.self)
      chips.push(
        h(
          "span",
          { class: "chip" },
          tp("talk.askedBy", { who: m.by.relation ? ctx.t(`me.relation.${m.by.relation}`) : "" }),
        ),
      );

    const sources = sourceLines(m.sources, lang);
    const edu = educationSource(m.sources);
    const offer = m.kind === "answer" ? openOffer(data.messages, m) : null;
    const actions: (HTMLElement | null)[] = [];
    if (m.kind !== "question") actions.push(playButton(spokenOf(m, lang, tp("say.inEnglish"))));
    if (offer === "education") {
      actions.push(
        h(
          "button",
          {
            class: "btn primary",
            type: "button",
            onclick: () =>
              void follow(`${encodeURIComponent(m.parentId ?? "")}/education`, { yes: true, method: "tap" }),
          },
          icon("check"),
          tp("talk.searchYes"),
        ),
        h(
          "button",
          {
            class: "btn",
            type: "button",
            onclick: () =>
              void follow(`${encodeURIComponent(m.parentId ?? "")}/education`, { yes: false, method: "tap" }),
          },
          icon("x"),
          tp("talk.searchNo"),
        ),
      );
    }
    if (offer === "forward")
      actions.push(
        h(
          "button",
          {
            class: "btn primary",
            type: "button",
            onclick: () => void follow(`${encodeURIComponent(m.parentId ?? "")}/forward`, {}),
          },
          icon("send"),
          tp("talk.sendToDoctor"),
        ),
      );
    if (tone === "emergency") {
      actions.unshift(
        h("a", { class: "btn danger xl", href: "tel:108" }, icon("alert"), tp("emergency.call")),
      );
      if (m.emergency === "self_harm")
        actions.unshift(
          h("a", { class: "btn danger xl", href: "tel:14416" }, icon("heart"), tp("emergency.teleManas")),
        );
    }

    return h(
      "article",
      { class: `card stack talk-${tone}`, "data-kind": m.kind, "data-tone": tone },
      chips.length ? h("div", { class: "chips" }, ...chips) : null,
      h(
        "p",
        { class: "me-what", lang: body.lang.slice(0, 2) },
        tone === "emergency" ? icon("octagon") : null,
        ...body.text.split("\n").flatMap((line, i) => (i ? [h("br"), line] : [line])),
      ),
      body.englishNote ? h("p", { class: "muted" }, tp("talk.englishOnly")) : null,
      sources.length
        ? h(
            "ul",
            { class: "me-lines" },
            ...sources.map((s) =>
              h(
                "li",
                {},
                h("small", { class: "muted" }, s.label),
                h("br"),
                `“${s.quote}”`,
                s.notChecked ? h("small", { class: "muted" }, ` · ${tp("talk.notChecked")}`) : null,
              ),
            ),
          )
        : null,
      edu
        ? h(
            "p",
            {},
            h(
              "small",
              { class: "muted" },
              h("a", { href: edu.url, target: "_blank", rel: "noopener" }, edu.title),
              ` · ${edu.source} · ${edu.retrieved}`,
            ),
          )
        : null,
      actions.length ? h("div", { class: "row" }, ...actions) : null,
    );
  };
  const drawThread = () => {
    const rows = shown(data.messages);
    replace(list, ...(rows.length ? rows.map(messageEl) : [h("p", { class: "empty" }, tp("talk.empty"))]));
  };

  drawFeeling();
  drawThread();
  replace(
    ctx.el,
    h("h1", {}, icon("message"), " ", tp("talk.title")),
    h("p", { class: "muted" }, tp("talk.intro")),
    replies,
    feelingCard,
    form,
    list,
  );
  list.lastElementChild?.scrollIntoView?.({ block: "nearest" });
}
