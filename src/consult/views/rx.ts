import { h, icon, replace } from "../../lib/dom.ts";
import {
  amountText,
  durationLabel,
  formAbbrev,
  frequencyLabel,
  rxDisplayName,
  timingLabel,
} from "../../../shared/clinical/readback.ts";
import type { RxItem } from "../../../shared/schemas/note.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { flagChip } from "./flags.ts";
import { aiText, arrive, delBtn, editInput, once, whereFrom } from "./parts.ts";

const CELL_NAMES: Record<string, string> = {
  strength: "Strength",
  dose: "Dose",
  pattern: "When",
  timing: "Food",
  duration: "Duration",
};
/** Values a person reads out or types back: JetBrains Mono, tabular. */
const MONO = new Set(["strength", "dose", "pattern", "duration"]);
const FLAG_FIELD: Record<string, string> = { pattern: "frequency" };

/** The doctor accepted this field as not said ("as directed", docs/safety.md). */
const asDirected = (rx: RxItem, field: string) =>
  rx.overrides.some((o) => o.kind === "missing_field" && o.field === (FLAG_FIELD[field] ?? field));

/**
 * One part of a medicine (its strength, dose, when, food or duration): a button that opens it for editing (type or
 * dictate), the editor itself, or plain text once the note is confirmed. A missing part says so in amber.
 */
function part(
  s: State,
  rx: RxItem,
  field: string,
  value: string | null,
  current: string,
  hd: Handlers,
): HTMLElement {
  if (s.ui.editing?.id === rx.id && s.ui.editing.field === field && !s.locked)
    return h(
      "span",
      { class: "editing" },
      editInput(current, (v, next) => {
        hd.editRx(rx.id, field, v);
        // Saving re-draws the list, which swallows a click on another part: open that part here.
        const [id, nextField] = next?.dataset["cell"]?.split("|") ?? [];
        if (id && nextField) hd.startEdit(id, nextField);
      }),
    );
  const missing = rx.flags.some(
    (f) =>
      f.kind === "missing_field" && (f.field === field || (field === "pattern" && f.field === "frequency")),
  );
  const shown =
    value ?? (asDirected(rx, field) ? "as directed" : missing ? `${CELL_NAMES[field]} missing` : null);
  const cls = `${MONO.has(field) && value ? "mono" : ""} ${missing ? "missing" : ""} ${value ? aiText(s, rx.provenance) : ""}`;
  if (s.locked) return h("span", { class: `part ${cls}` }, shown ?? "");
  return h(
    "button",
    {
      class: `part cell-btn ${cls} ${shown ? "" : "add"}`,
      type: "button",
      "data-cell": `${rx.id}|${field}`,
      title: "Edit: type or dictate",
      // An empty part says what it is and that it is empty.
      "aria-label": `${CELL_NAMES[field] ?? field} for ${rxDisplayName(rx)}: ${value ?? "empty"}. Edit`,
      onclick: () => hd.startEdit(rx.id, field),
    },
    shown ?? `+ ${CELL_NAMES[field]?.toLowerCase()}`,
  );
}

let primed = false;

/** Where the row's read-back stands: reading now, read back (a tick, once), skipped, a missing part, or not yet. */
function status(s: State, rx: RxItem): HTMLElement {
  if (s.ui.readingId === rx.id) return h("span", { class: "chip reading" }, icon("volume"), "Reading");
  if (rx.readBack === "confirmed") {
    const pop = once(`ok:${rx.id}`) && primed ? "pop" : "";
    return h("span", { class: `chip verified ${pop}` }, icon("check"), "Read back");
  }
  const missing = rx.flags.find((f) => f.kind === "missing_field");
  if (missing && !s.locked)
    return h("span", { class: "chip warn" }, icon("alert"), `No ${missing.field ?? "value"}`);
  if (rx.readBack === "skipped") return h("span", { class: "chip warn" }, "Skipped");
  return h("span", { class: "chip" }, "Not read yet");
}

/**
 * Under the row being read: the sentence Dictora says, and Yes or Change. The buttons carry no row id, so the one
 * the doctor pressed keeps focus as the read-back moves to the next row.
 */
function reading(s: State, rx: RxItem, hd: Handlers): HTMLElement {
  const missing = rx.flags.find((f) => f.kind === "missing_field");
  const allergy = rx.flags.some((f) => f.kind === "allergy");
  return h(
    "div",
    { class: "rb-act" },
    h("p", { class: "readback-text" }, icon("volume"), h("span", {}, s.ui.readText ?? "")),
    missing
      ? h("p", { class: "why" }, `Say the ${missing.field ?? "missing value"} now, or use Add.`)
      : allergy
        ? null
        : h(
            "div",
            { class: "rb-answer" },
            h(
              "button",
              { class: "btn primary sm", type: "button", onclick: () => hd.answer("yes") },
              icon("check"),
              "Yes",
            ),
            h(
              "button",
              { class: "btn outline sm", type: "button", onclick: () => hd.answer("no") },
              "Change",
            ),
            h("span", { class: "why" }, "or say “yes” or “haan”"),
          ),
  );
}

/**
 * How to take it, as one line ("1 tablet, 1-0-1 (BD), after food, 5 days"); a part not said yet and not needed
 * waits at the end as "+ food", so it can be added with a tap.
 */
function how(s: State, rx: RxItem, hd: Handlers): HTMLElement {
  const food = rx.timing ? timingLabel(rx.timing).toLowerCase() : null;
  const parts = [
    part(s, rx, "dose", rx.dose, rx.dose ?? "", hd),
    part(
      s,
      rx,
      "pattern",
      rx.pattern || rx.frequency ? frequencyLabel(rx) : null,
      rx.pattern ?? rx.frequency ?? "",
      hd,
    ),
    part(s, rx, "timing", food, rx.timing ? timingLabel(rx.timing) : "", hd),
    part(
      s,
      rx,
      "duration",
      rx.durationValue != null || rx.frequency === "SOS" || rx.frequency === "STAT"
        ? durationLabel(rx)
        : null,
      rx.durationValue != null ? amountText(rx.durationValue, rx.durationUnit) : "",
      hd,
    ),
  ];
  // The part being edited holds an input, which has no text: it keeps its place in the line.
  const said = parts.filter(
    (p) => p.classList.contains("editing") || (!p.classList.contains("add") && p.textContent),
  );
  const later = parts.filter((p) => p.classList.contains("add"));
  return h(
    "span",
    { class: "how" },
    said.flatMap((p, i) => (i ? [", ", p] : [p])),
    later.length ? h("span", { class: "adds" }, later) : null,
  );
}

function row(s: State, rx: RxItem, hd: Handlers): HTMLElement {
  const red = rx.flags.some((f) => f.severity === "red");
  const flagged = rx.flags.length > 0 && !s.locked;
  return h(
    "div",
    {
      class: [
        "rxrow",
        flagged ? (red ? "flag-red" : "flag-amber") : "",
        s.ui.readingId === rx.id ? "reading" : "",
        rx.readBack === "confirmed" ? "ok" : "",
        arrive(s, rx.id),
      ].join(" "),
      "data-rx": rx.id,
    },
    h(
      "span",
      { class: "nm" },
      rx.form ? h("span", { class: "form" }, formAbbrev(rx.form)) : null,
      h("span", { class: aiText(s, rx.provenance) }, rxDisplayName(rx)),
      " ",
      part(s, rx, "strength", rx.strength, rx.strength ?? "", hd),
      rx.brand ? h("span", { class: "brand" }, ` (${rx.brand})`) : null,
    ),
    h(
      "span",
      { class: "st" },
      status(s, rx),
      s.locked ? null : delBtn(rxDisplayName(rx), () => hd.deleteItem("rx", rx.id)),
    ),
    how(s, rx, hd),
    rx.instructions ? h("p", { class: "instr" }, rx.instructions) : null,
    flagged
      ? h(
          "div",
          { class: "flags-row" },
          rx.flags.map((f) => flagChip(rx, f, hd)),
        )
      : null,
    s.ui.readingId === rx.id && !s.locked ? reading(s, rx, hd) : null,
    s.locked ? null : whereFrom(rx.id, rx.sourceText),
  );
}

/** The prescription: one card per medicine, each part editable, its flags under it, its read-back on the right. */
export function renderRx(el: HTMLElement, s: State, hd: Handlers): void {
  const rows = s.note.plan.rx;
  replace(
    el,
    rows.length
      ? h(
          "div",
          { class: `rx ${s.ui.readingId ? "staging" : ""}` },
          rows.map((rx) => row(s, rx, hd)),
        )
      : h(
          "p",
          { class: "lead" },
          "No medicines yet. Say each one, like “Paracetamol 650, one tablet twice daily after food, for 5 days.”",
        ),
  );
  primed = true;
}
