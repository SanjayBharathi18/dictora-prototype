import { h, icon } from "../../lib/dom.ts";
import { rxDisplayName } from "../../../shared/clinical/readback.ts";
import type { Flag, RxItem } from "../../../shared/schemas/note.ts";
import type { Handlers } from "../handlers.ts";

const btn = (label: string, run: () => void, cls = "btn sm", aria?: string) =>
  h("button", { class: cls, type: "button", onclick: run, "aria-label": aria ?? null }, label);

/**
 * One safety flag on a medicine row, with the doctor's ways to answer it. Red (an allergy) and amber (check it) both
 * carry an icon and words, never colour alone.
 */
export function flagChip(rx: RxItem, f: Flag, hd: Handlers): HTMLElement {
  const name = rxDisplayName(rx);
  const chip = h(
    "div",
    { class: `flag ${f.severity}` },
    icon(f.severity === "red" ? "octagon" : "alert", { fill: true }),
    h("span", { class: "flag-msg" }, f.message),
  );
  const actions = h("span", { class: "flag-actions" });
  chip.append(actions);
  if (f.kind === "sound_alike") {
    for (const o of f.options)
      actions.append(
        btn(o === rx.generic ? `Yes, ${o}` : `Change to ${o}`, () => hd.flagAction(rx.id, f, o)),
      );
  } else if (f.kind === "missing_field") {
    const field = f.field === "duration" ? "duration" : f.field === "frequency" ? "pattern" : "dose";
    actions.append(
      btn(
        "Add",
        () => hd.startEdit(rx.id, field),
        "btn sm",
        `Add the ${f.field ?? "missing value"} for ${name}`,
      ),
      btn(
        "As directed",
        () => hd.flagAction(rx.id, f, "as directed"),
        "btn sm outline",
        `${name}: ${f.field} as directed`,
      ),
    );
  } else if (f.kind === "not_in_formulary") {
    for (const o of f.options) actions.append(btn(`Did you say ${o}?`, () => hd.flagAction(rx.id, f, o)));
    actions.append(btn("Keep as said", () => hd.flagAction(rx.id, f, "keep"), "btn sm outline"));
  } else if (f.kind === "allergy") {
    actions.append(
      btn("Remove", () => hd.deleteItem("rx", rx.id), "btn sm danger", `Remove ${name}`),
      btn(
        "Override",
        () => hd.flagAction(rx.id, f, "override"),
        "btn sm outline",
        `Override the allergy warning for ${name}`,
      ),
    );
  } else if (f.kind === "duplicate") {
    actions.append(
      btn("Remove this row", () => hd.deleteItem("rx", rx.id), "btn sm", `Remove this ${name} row`),
    );
  } else if (f.kind === "low_confidence") {
    actions.append(
      btn("Edit", () => hd.startEdit(rx.id, "strength"), "btn sm", `Edit the strength of ${name}`),
      btn("It's right", () => hd.flagAction(rx.id, f, "keep"), "btn sm outline"),
    );
  }
  return chip;
}
