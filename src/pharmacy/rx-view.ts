import { h } from "../lib/dom.ts";
import { formAbbrev, rxDisplayName } from "../../shared/clinical/readback.ts";
import { counterRow } from "../../shared/clinical/dispense.ts";
import type { RxItem } from "../../shared/schemas/note.ts";

/** "TAB. APIXABAN 2.5 mg" as plain text, for a control's accessible name. */
function medicineText(x: RxItem): string {
  return [formAbbrev(x.form), rxDisplayName(x), x.strength].filter(Boolean).join(" ");
}

/** "TAB. APIXABAN 2.5 mg": the strength stays on one line, so "2.5" never leaves "mg". */
function medicineName(x: RxItem): HTMLElement {
  return h(
    "strong",
    { class: "med-name" },
    `${formAbbrev(x.form)} ${rxDisplayName(x)}`.trim(),
    x.strength ? [" ", h("span", { class: "keep" }, x.strength)] : null,
  );
}

const DASH = "—";

/** "10 tablets" with the number in bold: what the counter counts out. */
function quantity(text: string | null): (HTMLElement | string)[] {
  if (!text) return [DASH];
  const [n = "", ...unit] = text.split(" ");
  return [h("b", {}, n), ` ${unit.join(" ")}`];
}

export type RxTableOpts = {
  /** The patient's first name, for the table's caption. */
  name: string;
  /** Ids of the rows the pharmacy does not have. */
  missing: string[];
  /** The order is still open: a missing row says "Not in stock", else "Was not in stock". */
  open: boolean;
  /** Ticking what is not in stock: each row has a tick box. */
  picking: boolean;
  onPick: (x: RxItem, missing: boolean) => void;
};

/**
 * The medicines of an order as the counter fills them: the name, how many to hand over, how much at a time, food,
 * when in the day and how long, from the row's structured fields only, never the doctor's free text
 * (`counterRow` in shared/clinical/dispense.ts). What cannot be known shows a dash. A medicine the pharmacy does not have
 * is marked on its row. On a phone each row becomes a small card, each value under its column's name.
 */
export function rxTable(rx: RxItem[], opts: RxTableOpts): HTMLElement {
  const cols = ["Medicine", "Quantity", "At a time", "Food", "When", "Duration"];
  return h(
    "div",
    { class: "otable-wrap" },
    h(
      "table",
      { class: "data otable" },
      h("caption", { class: "visually-hidden" }, `Medicines for ${opts.name}`),
      h("thead", {}, h("tr", {}, ...cols.map((c) => h("th", { scope: "col" }, c)))),
      h("tbody", {}, ...rx.map((x) => row(x, opts))),
    ),
  );
}

function row(x: RxItem, opts: RxTableOpts): HTMLElement {
  const c = counterRow(x);
  const missing = opts.missing.includes(x.id);
  const name = opts.picking
    ? h(
        "label",
        { class: "pick" },
        h("input", {
          type: "checkbox",
          checked: missing || null,
          "aria-label": `Not in stock: ${medicineText(x)}`,
          onchange: (e: Event) => opts.onPick(x, (e.target as HTMLInputElement).checked),
        }),
        medicineName(x),
      )
    : medicineName(x);
  const cell = (label: string, ...value: (HTMLElement | string | null)[]) =>
    h("td", { "data-label": label }, ...value);
  return h(
    "tr",
    { class: missing ? "missing" : null, "data-rx": x.id },
    h(
      "th",
      { scope: "row" },
      h(
        "span",
        { class: "med-cell" },
        name,
        missing
          ? h("span", { class: "badge scripted" }, opts.open ? "Not in stock" : "Was not in stock")
          : null,
      ),
    ),
    cell("Quantity", ...quantity(c.quantity)),
    cell("At a time", c.dose ?? DASH),
    cell("Food", c.food ?? DASH),
    cell("When", c.when ?? DASH, c.pattern ? h("span", { class: "mono pat" }, c.pattern) : null),
    cell("Duration", c.duration ?? DASH),
  );
}
