import { h, icon } from "../lib/dom.ts";
import { isDictationBurst } from "./burst.ts";
import { createLiveText } from "./live-text.ts";

export type DictationSource = "wispr" | "typed" | "webspeech" | "scripted" | "cloud";

export type DictationBox = {
  el: HTMLElement;
  textarea: HTMLTextAreaElement;
  focus(): void;
  /** The mic starts: text already in the box (typed, not yet filed) stays in front (BUG-025). */
  startLive(): void;
  /** Words the mic is still hearing; replaced by the next call. */
  setInterim(text: string): void;
  /** Words the mic has settled on; added after the earlier ones. */
  addFinal(text: string): void;
  submitNow(source: DictationSource): Promise<void>;
  /** Types the text, submits it, and resolves once the submit handler has finished (BUG-014). */
  type(text: string, source: DictationSource, msPerChar?: number): Promise<void>;
};

export function createDictationBox(opts: {
  id: string;
  label: string;
  placeholder: string;
  onSubmit: (text: string, source: DictationSource) => void | Promise<void>;
}): DictationBox {
  const textarea = h("textarea", {
    id: opts.id,
    rows: 3,
    placeholder: opts.placeholder,
    "aria-describedby": `${opts.id}-hint`,
    autocomplete: "off",
    spellcheck: "false",
  });
  const typedHint = h("span", { class: "typed-hint", hidden: true }, h("kbd", {}, "Enter"), " to file it");
  const el = h(
    "div",
    { class: "dictation" },
    h("label", { class: "visually-hidden", for: opts.id }, opts.label),
    textarea,
    h(
      "div",
      { class: "hint", id: `${opts.id}-hint` },
      h("span", { class: "chip info ready" }, icon("mic"), "Wispr Flow ready"),
      h(
        "span",
        {},
        "Hold ",
        h("kbd", {}, "Ctrl"),
        "+",
        h("kbd", {}, "Win"),
        " (Mac: ",
        h("kbd", {}, "Fn"),
        ") to dictate with Wispr Flow · or ",
        h("kbd", {}, "F2"),
        " for the in-app mic",
      ),
      typedHint,
    ),
  );

  let burstTimer: number | undefined;
  let lastWasTyping = false;
  const live = createLiveText();

  const submit = async (source: DictationSource): Promise<void> => {
    clearTimeout(burstTimer);
    const text = textarea.value.trim();
    live.reset();
    if (!text) return;
    textarea.value = "";
    typedHint.hidden = true;
    await opts.onSubmit(text, source);
  };

  textarea.addEventListener("input", (e) => {
    // Typing or pasting while the mic is live: keep the box as the doctor left it.
    live.keep(textarea.value);
    const ie = e as InputEvent;
    const bulk = isDictationBurst(ie.inputType, ie.data ?? ie.dataTransfer?.getData("text/plain"));
    if (bulk) {
      lastWasTyping = false;
      clearTimeout(burstTimer);
      burstTimer = window.setTimeout(() => void submit("wispr"), 700);
    } else {
      lastWasTyping = true;
      clearTimeout(burstTimer);
      typedHint.hidden = !textarea.value.trim();
    }
  });

  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      void submit(lastWasTyping ? "typed" : "wispr");
    }
  });

  return {
    el,
    textarea,
    focus: () => textarea.focus({ preventScroll: true }),
    startLive: () => live.keep(textarea.value),
    setInterim(text) {
      textarea.value = live.interim(text);
    },
    addFinal(text) {
      textarea.value = live.final(text);
    },
    submitNow: submit,
    async type(text, source, msPerChar = 18) {
      textarea.focus({ preventScroll: true });
      textarea.value = "";
      live.reset();
      for (const ch of text) {
        textarea.value += ch;
        await new Promise((r) => setTimeout(r, msPerChar));
      }
      await new Promise((r) => setTimeout(r, 300));
      await submit(source);
    },
  };
}
