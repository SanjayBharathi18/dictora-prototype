import { h, icon } from "../../lib/dom.ts";
import { rxDisplayName } from "../../../shared/clinical/readback.ts";
import type { Flag, RxItem } from "../../../shared/schemas/note.ts";
import type { Handlers } from "../handlers.ts";

/** One safety flag on a medicine row, with the doctor's ways to answer it. */
export function flagChip(rx: RxItem, f: Flag, hd: Handlers): HTMLElement {
  const chip = h(
    "div",
    { class: `flag ${f.severity}` },
    icon(f.severity === "red" ? "octagon" : "alert"),
    h("span", {}, f.message),
  );
  if (f.kind === "sound_alike") {
    for (const o of f.options)
      chip.append(
        h(
          "button",
          { class: "btn sm", type: "button", onclick: () => hd.flagAction(rx.id, f, o) },
          o === rx.generic ? `Yes, ${o}` : `Change to ${o}`,
        ),
      );
  } else if (f.kind === "missing_field") {
    chip.append(
      h(
        "button",
        {
          class: "btn sm",
          type: "button",
          onclick: () =>
            hd.startEdit(
              rx.id,
              f.field === "duration" ? "duration" : f.field === "frequency" ? "pattern" : "dose",
            ),
        },
        "Add",
      ),
    );
    chip.append(
      h(
        "button",
        { class: "btn sm ghost", type: "button", onclick: () => hd.flagAction(rx.id, f, "as directed") },
        "As directed",
      ),
    );
  } else if (f.kind === "not_in_formulary") {
    for (const o of f.options)
      chip.append(
        h(
          "button",
          { class: "btn sm", type: "button", onclick: () => hd.flagAction(rx.id, f, o) },
          `Did you say ${o}?`,
        ),
      );
    chip.append(
      h(
        "button",
        { class: "btn sm ghost", type: "button", onclick: () => hd.flagAction(rx.id, f, "keep") },
        "Keep as said",
      ),
    );
  } else if (f.kind === "allergy") {
    chip.append(
      h(
        "button",
        {
          class: "btn sm danger",
          type: "button",
          "aria-label": `Remove ${rxDisplayName(rx)}`,
          onclick: () => hd.deleteItem("rx", rx.id),
        },
        "Remove",
      ),
    );
    chip.append(
      h(
        "button",
        { class: "btn sm ghost", type: "button", onclick: () => hd.flagAction(rx.id, f, "override") },
        "Override",
      ),
    );
  } else if (f.kind === "duplicate") {
    chip.append(
      h(
        "button",
        { class: "btn sm", type: "button", onclick: () => hd.deleteItem("rx", rx.id) },
        "Remove this row",
      ),
    );
  } else if (f.kind === "low_confidence") {
    chip.append(
      h(
        "button",
        { class: "btn sm", type: "button", onclick: () => hd.startEdit(rx.id, "strength") },
        "Edit",
      ),
    );
    chip.append(
      h(
        "button",
        { class: "btn sm ghost", type: "button", onclick: () => hd.flagAction(rx.id, f, "keep") },
        "It's right",
      ),
    );
  }
  return chip;
}
