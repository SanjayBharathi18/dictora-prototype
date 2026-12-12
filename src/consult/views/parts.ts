import { h, icon } from "../../lib/dom.ts";
import type { State } from "../store.ts";

const provTag = (p: string) =>
  p === "doctor"
    ? null
    : h(
        "span",
        { class: "ai-tag", title: "Filled by Dictora — check it" },
        p === "rules"
          ? "Rules draft"
          : p === "scripted"
            ? "AI draft (demo)"
            : p === "intake"
              ? "Intake"
              : "AI draft",
      );

/** A confirmed note is the doctor's signed record: no "draft" markers on it (BUG-055). */
export const draftClass = (s: State, p: string | null | undefined) =>
  p && p !== "doctor" && !s.locked ? "ai-draft" : "";
export const tag = (s: State, p: string) => (s.locked ? null : provTag(p));

/** "what" names the item, so a screen reader hears "Remove Paracetamol", not ten "Remove"s (BUG-059). */
export function delBtn(what: string, fn: () => void): HTMLElement {
  const name = `Remove ${what.length > 60 ? `${what.slice(0, 57)}…` : what}`;
  return h(
    "button",
    { class: "icon-btn tiny", type: "button", "aria-label": name, title: name, onclick: fn },
    icon("x"),
  );
}

/** `commit` also gets the control focus moved to, if the edit ended by clicking one. */
export function editInput(value: string, commit: (v: string, next: HTMLElement | null) => void): HTMLElement {
  const input = h("input", {
    class: "text cell-input",
    value,
    "aria-label": "Edit value — type or dictate with Wispr Flow",
  }) as HTMLInputElement;
  let done = false;
  const finish = (next: HTMLElement | null = null) => {
    if (done) return;
    done = true;
    commit(input.value, next);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") finish();
    if (e.key === "Escape") {
      done = true;
      commit(value, null);
    }
  });
  input.addEventListener("blur", (e) =>
    finish(e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null),
  );
  queueMicrotask(() => {
    input.focus();
    input.select();
  });
  return input;
}
