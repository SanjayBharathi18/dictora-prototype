import { h, icon } from "../lib/dom.ts";

export type DictationSource = "wispr" | "typed" | "webspeech" | "scripted" | "cloud";

export type DictationBox = {
  el: HTMLElement;
  textarea: HTMLTextAreaElement;
  focus(): void;
  setLive(text: string): void;
  submitNow(source: DictationSource): void;
  type(text: string, source: DictationSource, msPerChar?: number): Promise<void>;
};

export function createDictationBox(opts: {
  id: string;
  label: string;
  placeholder: string;
  onSubmit: (text: string, source: DictationSource) => void;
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
  let processedUpTo = "";

  const submit = (source: DictationSource) => {
    clearTimeout(burstTimer);
    const text = textarea.value.trim();
    if (!text) return;
    textarea.value = "";
    processedUpTo = "";
    typedHint.hidden = true;
    opts.onSubmit(text, source);
  };

  textarea.addEventListener("input", (e) => {
    const ie = e as InputEvent;
    const bulk =
      ie.inputType === "insertFromPaste" ||
      ie.inputType === "insertFromDrop" ||
      ie.inputType === "insertReplacementText" ||
      (ie.inputType === "insertText" && (ie.data?.length ?? 0) > 3);
    if (bulk) {
      lastWasTyping = false;
      clearTimeout(burstTimer);
      burstTimer = window.setTimeout(() => submit("wispr"), 700);
    } else {
      lastWasTyping = true;
      clearTimeout(burstTimer);
      typedHint.hidden = !textarea.value.trim();
    }
  });

  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      submit(lastWasTyping ? "typed" : "wispr");
    }
  });

  return {
    el,
    textarea,
    focus: () => textarea.focus({ preventScroll: true }),
    setLive(text) {
      textarea.value = processedUpTo ? `${processedUpTo} ${text}`.trim() : text;
    },
    submitNow: submit,
    async type(text, source, msPerChar = 18) {
      textarea.focus({ preventScroll: true });
      textarea.value = "";
      for (const ch of text) {
        textarea.value += ch;
        await new Promise((r) => setTimeout(r, msPerChar));
      }
      await new Promise((r) => setTimeout(r, 300));
      submit(source);
    },
  };
}
