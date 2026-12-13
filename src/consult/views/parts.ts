import { h, icon, type IconName } from "../../lib/dom.ts";
import type { Stage } from "../stages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";

const TAG_LABEL: Record<string, string> = {
  ai: "AI draft",
  rules: "Rules draft",
  scripted: "AI draft (demo)",
  intake: "Intake",
};

/** A confirmed note is the doctor's signed record: no "draft" markers on it. */
export const draftClass = (s: State, p: string | null | undefined) =>
  p && p !== "doctor" && !s.locked ? "ai-draft" : "";

/** A value Dictora drafted: the violet dotted underline, until the doctor confirms or edits it. */
export const aiText = (s: State, p: string | null | undefined) =>
  s.locked || !p || p === "doctor" ? "" : "ai-text";

/**
 * The tag beside a step's heading: what made its drafts (AI, the rules or the demo script; docs/safety.md), or
 * "Doctor-verified" once the note is confirmed. Nothing when the doctor wrote everything.
 */
export function stepTag(s: State, provenances: (string | null | undefined)[]): HTMLElement | null {
  if (s.locked) return h("span", { class: "chip verified tag" }, icon("check"), "Doctor-verified");
  const kinds = [...new Set(provenances.filter((p): p is string => !!p && p !== "doctor"))];
  if (!kinds.length) return null;
  return h(
    "span",
    { class: "tags" },
    kinds.map((p) =>
      h("span", { class: "ai-tag", title: "Filled by Dictora. Check it." }, TAG_LABEL[p] ?? "AI draft"),
    ),
  );
}

/** A step's heading row: the title, and a tag or a control on the right. */
export function rowH(title: string, id: string, ...right: (HTMLElement | null)[]): HTMLElement {
  return h("div", { class: "row-h" }, h("h2", { id }, title), ...right);
}

/** The way on to the next step: one primary button, at the foot of the panel. */
export function nextStep(hd: Handlers, label: string, stage: Stage): HTMLElement {
  return h(
    "div",
    { class: "confirm-row" },
    h(
      "button",
      { class: "btn primary", type: "button", onclick: () => hd.goto(stage) },
      label,
      icon("right"),
    ),
  );
}

/** A label and its values, as the kv list: a short term on the left, what was said on the right. */
export function kv(
  rows: ([string, HTMLElement | (HTMLElement | string | null)[] | null] | null)[],
): HTMLElement {
  return h(
    "dl",
    { class: "kv" },
    rows.flatMap((r) => (r && r[1] ? [h("dt", {}, r[0]), h("dd", {}, r[1])] : [])),
  );
}

/** A line of provenance under a value: where it is from. */
export const src = (ic: IconName, text: string) => h("span", { class: "src" }, icon(ic), text);

/*
 * The views are drawn again on every change, so an effect tied to a new element would replay each time. `once`
 * says yes the first time a key is seen in this page, so an item rises in when it is filed, and not again.
 */
const seen = new Set<string>();
export function once(key: string): boolean {
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}

/** "new-item" for an item just filed (it rises in), the first time it is drawn. */
export const arrive = (s: State, id: string): string =>
  s.ui.highlight.has(id) && once(`new:${id}`) ? "new-item" : "";

/** "what" names the item, so a screen reader hears "Remove Paracetamol", not ten "Remove"s. */
export function delBtn(what: string, fn: () => void): HTMLElement {
  const name = `Remove ${what.length > 60 ? `${what.slice(0, 57)}…` : what}`;
  return h(
    "button",
    { class: "icon-btn tiny del", type: "button", "aria-label": name, title: name, onclick: fn },
    icon("x"),
  );
}

// Which quotes the doctor has open: they stay open when the view is drawn again.
const openQuotes = new Set<string>();

/** Where a drafted item came from: the words it was made from, one tap away (docs/safety.md). */
export function whereFrom(
  id: string,
  sourceText: string | null | undefined,
  lang?: string,
): HTMLElement | null {
  const said = sourceText?.trim();
  if (!said) return null;
  const d = h(
    "details",
    { class: "src-q", open: openQuotes.has(id) ? true : null },
    h("summary", {}, "Where this came from"),
    h("blockquote", { lang: lang ?? null }, said),
  );
  d.addEventListener("toggle", () => {
    if (d.open) openQuotes.add(id);
    else openQuotes.delete(id);
  });
  return d;
}

/** `commit` also gets the control focus moved to, if the edit ended by clicking one. */
export function editInput(value: string, commit: (v: string, next: HTMLElement | null) => void): HTMLElement {
  const input = h("input", {
    class: "text cell-input",
    value,
    "aria-label": "Edit value, type or dictate with Wispr Flow",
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

/** "1 medicine", "2 medicines". */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The patient's first name, and how the screens refer to them: she, he, or the name. */
export const firstName = (s: State): string => s.patient.name.split(" ")[0] ?? s.patient.name;
export const pronoun = (s: State): string =>
  s.patient.sex === "F" ? "she" : s.patient.sex === "M" ? "he" : firstName(s);
export const possessive = (s: State): string =>
  s.patient.sex === "F" ? "her" : s.patient.sex === "M" ? "his" : `${firstName(s)}'s`;
export const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
