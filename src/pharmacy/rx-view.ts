import { h } from "../lib/dom.ts";
import { formAbbrev, rxDisplayName } from "../../shared/clinical/readback.ts";
import { howToTake } from "../../shared/clinical/rx-brief.ts";
import type { RxItem } from "../../shared/schemas/note.ts";

/**
 * A medicine on a pharmacy card: "TAB. APIXABAN 2.5 mg", then how to take it ("1 tablet · 1-0-1 · 14 days"),
 * from the row's structured fields only, never the doctor's free text (BUG-135). The strength and each part
 * of the line stay on one line, so "2.5" never leaves "mg" in a narrow column (BUG-171).
 */
export function medicineLines(x: RxItem, opts: { brand?: boolean } = {}): (HTMLElement | string)[] {
  const keep = (text: string) => h("span", { class: "keep" }, text);
  return [
    h(
      "strong",
      {},
      `${formAbbrev(x.form)} ${rxDisplayName(x)}`.trim(),
      x.strength ? [" ", keep(x.strength)] : null,
    ),
    opts.brand && x.brand ? ` (${x.brand})` : "",
    h(
      "div",
      { class: "muted small" },
      howToTake(x).flatMap((part, i) => [i ? " · " : "", keep(part)]),
    ),
  ];
}
