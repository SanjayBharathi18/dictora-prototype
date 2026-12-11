import { h, icon, replace } from "../../lib/dom.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";

/** The read-back panel: the row being read with ✓ Correct / Change, or how many are left (hard rule 3). */
export function renderReadBack(el: HTMLElement, s: State, hd: Handlers): void {
  if (s.locked) {
    replace(el);
    return;
  }
  const pending = s.note.plan.rx.filter((r) => r.readBack !== "confirmed").length;
  const reading = s.note.plan.rx.find((r) => r.id === s.ui.readingId);
  replace(
    el,
    h(
      "div",
      { class: `readback ${reading ? "active" : ""}` },
      reading
        ? [
            h("p", { class: "eyebrow" }, icon("volume"), " Reading back — say “yes” / “haan” or “no”"),
            h("p", { class: "readback-text" }, s.ui.readText ?? ""),
            h(
              "div",
              { class: "row" },
              h(
                "button",
                { class: "btn verified lg", type: "button", onclick: () => hd.answer("yes") },
                icon("check"),
                "Correct",
              ),
              h(
                "button",
                { class: "btn lg", type: "button", onclick: () => hd.answer("no") },
                icon("pencil"),
                "Change",
              ),
            ),
          ]
        : h(
            "div",
            { class: "row between" },
            h(
              "p",
              {},
              s.note.plan.rx.length
                ? pending
                  ? `${pending} medicine(s) not read back yet. Each one is read aloud for your “yes”.`
                  : "All medicines read back and confirmed."
                : "No medicines to read back.",
            ),
            h(
              "div",
              { class: "row" },
              pending
                ? h(
                    "button",
                    { class: "btn primary", type: "button", onclick: () => hd.readBack() },
                    icon("volume"),
                    "Read back (Dictora read back)",
                  )
                : null,
              pending
                ? h(
                    "button",
                    { class: "btn ghost sm", type: "button", onclick: () => hd.skipReadBack() },
                    "Skip (logged)",
                  )
                : null,
            ),
          ),
    ),
  );
}
