import { ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { createDictationBox, type DictationSource } from "../voice/dictation-box.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import type { AskResult, Citation, Passage } from "../../shared/schemas/ask.ts";
import type { Access } from "./access.ts";
import { createMic } from "./mic.ts";
import { sourceButton, type OpenSource, type SourceRef } from "./source.ts";

const fromCitation = (c: Citation): SourceRef => c;
const fromPassage = (p: Passage): SourceRef => ({ ...p, quote: p.text });

/** Questions kept on screen with their answers; the oldest goes first. */
const KEEP = 4;

/** Questions any next doctor might ask of any record: record questions only, never advice. */
const TRY = ["Any allergies?", "Past operations?", "Why was a medicine stopped?"];

/**
 * "Ask her record" as a conversation: her doctor's question on the right, the answer from her record on the
 * left with its sources. Typed, dictated with Wispr Flow into the box, or said into the in-app mic (F2) in any of
 * the 7 languages. The answer is English; in Rules mode (or when the AI's answer didn't survive the check) the
 * matching passages are the answer, each with its label. It answers from her record only and never suggests a
 * diagnosis or treatment.
 */
export function askView(
  access: Access,
  cfg: AppConfig,
  open: OpenSource,
): { el: HTMLElement; cancelMic: () => void } {
  const thread = h("div", { class: "thread rec-thread", "aria-live": "polite" });
  let spokenIn: LangCode = "en-IN";
  let asking = false;

  const passage = (p: Passage) =>
    h("li", { class: "rec-pass" }, h("span", {}, p.text), sourceButton(fromPassage(p), open));
  const passages = (list: Passage[]) => h("ol", { class: "rec-passes" }, list.map(passage));

  const body = (r: AskResult): (HTMLElement | null)[] => {
    if (r.unanswerable && !r.passages.length)
      return [h("p", {}, "Nothing in her shared record matches this question.")];
    if (r.mode === "live" && r.unanswerable)
      return [
        h("p", {}, h("span", { class: "badge ai" }, "Live AI"), " The closest passages don't answer it."),
        h("details", { class: "rec-more" }, h("summary", {}, "Closest passages"), passages(r.passages)),
      ];
    if (r.mode === "live")
      return [
        h(
          "p",
          {},
          h(
            "span",
            { class: "badge ai", title: "Each sentence checked against its quoted source" },
            "Live AI",
          ),
          " ",
          r.answer,
        ),
        h(
          "ul",
          { class: "rec-passes" },
          r.citations.map((c) =>
            h("li", { class: "rec-pass" }, h("q", {}, c.quote), sourceButton(fromCitation(c), open)),
          ),
        ),
        h(
          "details",
          { class: "rec-more" },
          h("summary", {}, `All ${r.passages.length} passages found`),
          passages(r.passages),
        ),
      ];
    return [
      h(
        "p",
        {},
        h("span", { class: "badge", title: "No AI answer: the passages are the answer" }, "Rules mode"),
        " What her record says, best match first:",
      ),
      passages(r.passages),
    ];
  };

  const box = createDictationBox({
    id: "ask-record",
    label: "Ask her record",
    placeholder: "Ask her record, for example: any GI bleed history?",
    onSubmit: (text, source) => ask(text, source),
  });

  // Before the first question: three record questions to try (they never ask for advice).
  const tries = h(
    "div",
    { class: "rec-try" },
    h("span", { class: "why" }, "Try"),
    TRY.map((q) =>
      h(
        "button",
        {
          class: "chip",
          type: "button",
          onclick: () => {
            box.textarea.value = q;
            void box.submitNow("typed");
          },
        },
        q,
      ),
    ),
  );

  /** Her doctor's question, then the answer under it (loading until it comes); the oldest pair goes. */
  const block = (question: string) => {
    const answer = h(
      "div",
      { class: "bubble it" },
      h(
        "span",
        { class: "rec-skel", role: "status", "aria-label": "Looking in her record" },
        h("span", { class: "skel" }),
        h("span", { class: "skel" }),
      ),
    );
    tries.hidden = true;
    thread.append(h("p", { class: "bubble me" }, question), answer);
    while (thread.querySelectorAll(".bubble.me").length > KEEP) {
      thread.querySelector(".bubble.me")?.remove();
      thread.querySelector(".bubble.it")?.remove();
    }
    answer.scrollIntoView({ block: "nearest" });
    return (...content: (HTMLElement | null)[]) => replace(answer, ...content);
  };

  async function ask(text: string, source: DictationSource): Promise<void> {
    if (asking) return;
    asking = true;
    const fill = block(text);
    try {
      const lang = source === "cloud" || source === "webspeech" ? spokenIn : "en-IN";
      fill(...body(await access.call<AskResult>("POST", "/ask", { question: text, lang })));
    } catch (err) {
      if (err instanceof ApiErr && err.status === 403) return;
      fill(
        h(
          "p",
          { class: "rec-error", role: "alert" },
          err instanceof ApiErr && err.code === "invalid_body"
            ? "Ask a question of 2 to 500 characters."
            : err instanceof ApiErr
              ? `${err.message} ${err.hint}`
              : "Couldn't ask. Try again.",
        ),
      );
    } finally {
      asking = false;
    }
  }

  const mic = createMic(cfg, {
    id: "ask-mic",
    label: "Ask by voice with the in-app mic",
    onStart: () => box.startLive(),
    onInterim: (text) => box.setInterim(text),
    onHeard: async (text, lang, source) => {
      spokenIn = lang;
      box.textarea.value = text;
      await box.submitNow(source);
    },
  });

  const send = h("button", { class: "btn", type: "button" }, icon("send"), "Ask");
  send.addEventListener("click", () => {
    if (!box.textarea.value.trim()) {
      box.focus();
      return;
    }
    void box.submitNow("typed");
  });

  const section = h(
    "div",
    { class: "rec-ask" },
    h("div", { class: "row-h" }, h("h2", { id: "ask-title" }, "Ask her record")),
    h(
      "p",
      { class: "why" },
      "Answers come only from her shared record, each with its source. It never suggests a diagnosis or treatment.",
    ),
    thread,
    tries,
    h("div", { class: "rec-askbar" }, box.el, h("div", { class: "rec-askbar-row" }, mic.el, send)),
  );

  // F2: the in-app mic, as the box's hint says (no other control on this page uses it).
  const onKey = (e: KeyboardEvent) => {
    if (!section.isConnected) return document.removeEventListener("keydown", onKey);
    if (e.key !== "F2" || e.repeat || document.querySelector("dialog[open]")) return;
    // Only while the Ask tab is showing: the mic must never open for a hidden box.
    if (section.closest("[hidden]")) return;
    e.preventDefault();
    mic.toggle();
  };
  document.addEventListener("keydown", onKey);

  return { el: section, cancelMic: mic.cancel };
}
