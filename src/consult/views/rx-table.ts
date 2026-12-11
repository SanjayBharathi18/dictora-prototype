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
import { delBtn, draftClass, editInput, tag } from "./parts.ts";

/** The Prescription section: one row per medicine, each cell editable, with its flags under it. */
export function renderRx(el: HTMLElement, s: State, hd: Handlers): void {
  replace(
    el,
    h(
      "section",
      { class: "plan-sec rx" },
      h(
        "h3",
        {},
        icon("pill"),
        "Prescription (Rx)",
        s.note.plan.rx.length ? h("span", { class: "count" }, s.note.plan.rx.length) : null,
      ),
      rxTable(s, hd),
    ),
  );
}

const CELL_NAMES: Record<string, string> = {
  strength: "Strength",
  dose: "Dose",
  pattern: "When",
  timing: "Food",
  duration: "Duration",
};

function rxCell(
  s: State,
  rx: RxItem,
  field: string,
  display: string,
  hd: Handlers,
  current: string,
): HTMLElement {
  if (s.ui.editing?.id === rx.id && s.ui.editing.field === field && !s.locked) {
    return h(
      "td",
      { class: "editing" },
      editInput(current, (v, next) => {
        hd.editRx(rx.id, field, v);
        // Saving re-draws the table, which swallows a click on another cell: open that cell here
        // (BUG-122).
        const [id, nextField] = next?.dataset["cell"]?.split("|") ?? [];
        if (id && nextField) hd.startEdit(id, nextField);
      }),
    );
  }
  const missing = rx.flags.some(
    (f) =>
      f.kind === "missing_field" && (f.field === field || (field === "pattern" && f.field === "frequency")),
  );
  return h(
    "td",
    {
      class: `${missing ? "missing" : ""} ${field === "pattern" || field === "strength" || field === "duration" ? "nowrap" : ""}`,
    },
    s.locked
      ? display
      : h(
          "button",
          {
            class: "cell-btn",
            type: "button",
            "data-cell": `${rx.id}|${field}`,
            title: "Click to edit (type or dictate)",
            // An empty cell shows "—": the name says what it is and that it is empty (BUG-059).
            "aria-label": `${CELL_NAMES[field] ?? field} for ${rxDisplayName(rx)}: ${display === "—" ? "empty" : display}. Edit`,
            onclick: () => hd.startEdit(rx.id, field),
          },
          display,
        ),
  );
}

function rxTable(s: State, hd: Handlers): HTMLElement {
  const rows = s.note.plan.rx;
  if (!rows.length)
    return h(
      "p",
      { class: "faint empty-line" },
      "No medicines yet. Dictate them like: “Paracetamol 650 one tablet twice daily after food for 5 days.”",
    );
  return h(
    "div",
    { class: "table-scroll" },
    h(
      "table",
      { class: "data rx-table" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          ["#", "Medicine", "Strength", "Dose", "When (M-A-N)", "Food", "Duration", "Read back", ""].map(
            (t) => h("th", { scope: "col" }, t),
          ),
        ),
      ),
      h(
        "tbody",
        {},
        rows.flatMap((rx, i) => {
          const red = rx.flags.some((f) => f.severity === "red");
          const amber = rx.flags.length > 0;
          const tr = h(
            "tr",
            {
              class: `${red ? "flag-red" : amber ? "flag-amber" : ""} ${draftClass(s, rx.provenance)} ${s.ui.readingId === rx.id ? "reading" : ""} ${s.ui.highlight.has(rx.id) ? "new-item" : ""}`,
              "data-rx": rx.id,
            },
            h("td", { class: "num" }, i + 1),
            h(
              "td",
              { class: "med" },
              h("span", { class: "form" }, formAbbrev(rx.form)),
              " ",
              h("strong", {}, rxDisplayName(rx)),
              rx.brand ? h("span", { class: "brand" }, ` (${rx.brand})`) : null,
              rx.instructions ? h("div", { class: "faint small" }, rx.instructions) : null,
              tag(s, rx.provenance),
            ),
            rxCell(s, rx, "strength", rx.strength ?? "—", hd, rx.strength ?? ""),
            rxCell(s, rx, "dose", rx.dose ?? "—", hd, rx.dose ?? ""),
            rxCell(s, rx, "pattern", frequencyLabel(rx), hd, rx.pattern ?? rx.frequency ?? ""),
            rxCell(
              s,
              rx,
              "timing",
              timingLabel(rx.timing),
              hd,
              timingLabel(rx.timing) === "—" ? "" : timingLabel(rx.timing),
            ),
            rxCell(
              s,
              rx,
              "duration",
              durationLabel(rx),
              hd,
              rx.durationValue != null ? amountText(rx.durationValue, rx.durationUnit) : "",
            ),
            h(
              "td",
              {},
              rx.readBack === "confirmed"
                ? h("span", { class: "chip verified" }, icon("check"), "Yes")
                : rx.readBack === "skipped"
                  ? h("span", { class: "chip warn" }, "Skipped")
                  : h("span", { class: "chip" }, "Pending"),
            ),
            h("td", {}, s.locked ? null : delBtn(rxDisplayName(rx), () => hd.deleteItem("rx", rx.id))),
          );
          const flagsRow =
            rx.flags.length && !s.locked
              ? h(
                  "tr",
                  { class: `flags-row ${red ? "flag-red" : "flag-amber"}` },
                  h("td", {}),
                  h(
                    "td",
                    { colspan: 8 },
                    h(
                      "div",
                      { class: "flags" },
                      rx.flags.map((f) => flagChip(rx, f, hd)),
                    ),
                  ),
                )
              : null;
          return [tr, flagsRow].filter(Boolean) as HTMLElement[];
        }),
      ),
    ),
  );
}
