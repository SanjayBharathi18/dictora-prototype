import { h } from "./dom.ts";

/**
 * Asks for a short line of text in a modal dialog; resolves null when the user cancels.
 * Replaces `window.prompt`, which can't be styled, labelled or kept open on an error (BUG-059).
 * A plain text field, so Wispr Flow dictation works in it.
 */
export function askText(opts: {
  title: string;
  label: string;
  hint?: string;
  action: string;
  minLength: number;
  tooShort: string;
  danger?: boolean;
}): Promise<string | null> {
  const id = `ask-${Math.random().toString(36).slice(2, 8)}`;
  const input = h("input", {
    id: `${id}-input`,
    name: "answer",
    autocomplete: "off",
    "aria-describedby": `${id}-error${opts.hint ? ` ${id}-hint` : ""}`,
  });
  const error = h("p", { class: "error-text", id: `${id}-error`, role: "alert" });
  const cancel = h("button", { class: "btn", type: "button" }, "Cancel");
  const form = h(
    "form",
    { method: "dialog", novalidate: true },
    h("h2", { id: `${id}-title` }, opts.title),
    h("label", { class: "field" }, opts.label, input),
    opts.hint ? h("p", { class: "muted", id: `${id}-hint` }, opts.hint) : null,
    error,
    h(
      "div",
      { class: "row end" },
      cancel,
      h("button", { class: `btn ${opts.danger ? "danger" : "primary"}`, type: "submit" }, opts.action),
    ),
  );
  const dialog = h("dialog", { class: "ask-dialog", "aria-labelledby": `${id}-title` }, form);
  document.body.append(dialog);
  dialog.showModal();
  input.focus();
  return new Promise((resolve) => {
    const done = (value: string | null) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const value = input.value.trim();
      if (value.length < opts.minLength) {
        error.textContent = opts.tooShort;
        input.focus();
        return;
      }
      done(value);
    });
    cancel.addEventListener("click", () => done(null));
    // Esc closes a modal dialog: that is a cancel.
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      done(null);
    });
  });
}
