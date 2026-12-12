import { h, icon, replace } from "../../lib/dom.ts";
import { fmtDurationLong } from "../../lib/format.ts";
import { blockingIssues } from "../../../shared/clinical/gates.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";

/** The confirm area: what still blocks confirm, and the Confirm button; once confirmed, Send to patient. */
export function renderConfirm(el: HTMLElement, s: State, hd: Handlers): void {
  if (s.locked) {
    replace(
      el,
      h(
        "p",
        { class: "chip verified big-chip" },
        icon("checkCircle"),
        `Confirmed by doctor${s.visit.durationSeconds ? ` · ${fmtDurationLong(s.visit.durationSeconds)}` : ""}`,
      ),
      h(
        "button",
        { class: "btn primary lg", type: "button", onclick: () => hd.goto("done") },
        icon("send"),
        "Send to patient",
      ),
    );
    return;
  }
  const blocking = blockingIssues(s.note);
  replace(
    el,
    blocking.length
      ? h(
          "div",
          { class: "blocking" },
          h("p", { class: "eyebrow" }, `Needs your check before confirming (${blocking.length})`),
          h(
            "ul",
            { class: "plain" },
            blocking.map((b) =>
              h(
                "li",
                {},
                h(
                  "button",
                  {
                    class: "linklike",
                    type: "button",
                    onclick: () =>
                      b.kind === "readback_pending"
                        ? hd.readBack()
                        : b.kind === "empty_note"
                          ? hd.goto("diagnose")
                          : document
                              .querySelector(`[data-rx="${b.itemId}"]`)
                              ?.scrollIntoView({ block: "center", behavior: "smooth" }),
                  },
                  icon(b.kind === "allergy" ? "octagon" : "alert"),
                  " ",
                  b.message,
                ),
              ),
            ),
          ),
        )
      : null,
    h(
      "button",
      { class: "btn verified xl", type: "button", onclick: () => hd.confirm() },
      icon("checkCircle"),
      "Confirm prescription  (say “Dictora confirm” · Ctrl+Enter)",
    ),
  );
}
