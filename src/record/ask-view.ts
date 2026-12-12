import { ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { createDictationBox, type DictationSource } from "../voice/dictation-box.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import type { AskResult, Citation, Passage } from "../../shared/schemas/ask.ts";
import type { Access } from "./access.ts";
import { createMic } from "./mic.ts";
import { labelChip, type OpenSource, type SourceRef } from "./source.ts";

const fromCitation = (c: Citation): SourceRef => c;
const fromPassage = (p: Passage): SourceRef => ({ ...p, quote: p.text });

/**
 * "Ask her record" (R5): typed, dictated with Wispr Flow into the box, or said into the in-app mic in any of the
 * 7 languages. The answer is English with its sources; in Rules mode (or when the AI's answer didn't survive the
 * check) the matching passages are the answer, each with its label. States: listening, processing, heard, no mic;
 * then loading, the answer, Rules mode, or nothing found.
 */
export function askView(access: Access, cfg: AppConfig, open: OpenSource): HTMLElement {
  const answer = h("div", { class: "stack", "aria-live": "polite" });
  let spokenIn: LangCode = "en-IN";
  let asking = false;

  const sourceButton = (ref: SourceRef, text: string) =>
    h(
      "button",
      { class: "btn ghost", type: "button", title: ref.label, onclick: () => void open(ref) },
      icon("file"),
      text,
    );

  const passages = (list: Passage[]) =>
    h(
      "ol",
      {},
      list.map((p) =>
        h(
          "li",
          { class: "stack" },
          h("span", {}, p.text),
          h("span", { class: "row" }, labelChip(p.sourceKey, p.label), sourceButton(fromPassage(p), "Open")),
        ),
      ),
    );

  const show = (q: string, r: AskResult) => {
    const heading = h("p", { class: "muted" }, `You asked: "${q}"`);
    if (r.unanswerable && !r.passages.length) {
      replace(answer, heading, h("p", {}, "Nothing in her shared record matches this question."));
      return;
    }
    if (r.mode === "live" && r.unanswerable) {
      replace(
        answer,
        heading,
        h("p", {}, h("span", { class: "badge live" }, "Live AI"), " The passages below don't answer it."),
        h("details", {}, h("summary", {}, "Closest passages"), passages(r.passages)),
      );
      return;
    }
    if (r.mode === "live") {
      replace(
        answer,
        heading,
        h(
          "p",
          {},
          h(
            "span",
            { class: "badge live", title: "Each sentence checked against its quoted source" },
            "Live AI",
          ),
          " ",
          r.answer,
        ),
        h(
          "ul",
          {},
          r.citations.map((c) =>
            h(
              "li",
              { class: "row" },
              labelChip(c.sourceKey, c.label),
              h("span", { class: "small" }, `"${c.quote}"`),
              sourceButton(fromCitation(c), "Open"),
            ),
          ),
        ),
        h("details", {}, h("summary", {}, `All ${r.passages.length} passages found`), passages(r.passages)),
      );
      return;
    }
    replace(
      answer,
      heading,
      h(
        "p",
        {},
        h("span", { class: "badge rules", title: "No AI answer: the passages are the answer" }, "Rules mode"),
        " Passages from her record that match the question, best first.",
      ),
      passages(r.passages),
    );
  };

  const ask = async (text: string, source: DictationSource) => {
    if (asking) return;
    asking = true;
    replace(answer, h("p", { role: "status" }, icon("loader"), ` Looking in her record for "${text}"…`));
    try {
      const lang = source === "cloud" || source === "webspeech" ? spokenIn : "en-IN";
      show(text, await access.call<AskResult>("POST", "/ask", { question: text, lang }));
    } catch (err) {
      if (err instanceof ApiErr && err.status === 403) return;
      replace(
        answer,
        h(
          "p",
          { class: "error-text", role: "alert" },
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
  };

  const box = createDictationBox({
    id: "ask-record",
    label: "Ask her record",
    placeholder: "Ask her record, e.g. any GI bleed history?",
    onSubmit: ask,
  });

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

  return h(
    "section",
    { class: "card stack" },
    h("h2", {}, icon("message"), " Ask her record"),
    h(
      "p",
      { class: "small muted" },
      "Answers come only from her shared record, each with its source. Dictora never suggests a diagnosis or treatment.",
    ),
    box.el,
    mic,
    answer,
  );
}
