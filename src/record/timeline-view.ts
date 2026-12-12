import { h, icon } from "../lib/dom.ts";
import { labelDate } from "../../shared/record/provenance.ts";
import type { SharedTimeline } from "../../shared/schemas/record.ts";
import { labelChip, type OpenSource } from "./source.ts";

/**
 * Her timeline as the doctor may see it (R2.1, R2.2): confirmed visits at every hospital and her record items,
 * newest first, each with its source label; what she hid is left out and only counted.
 */
export function timelineView(t: SharedTimeline, open: OpenSource): HTMLElement {
  return h(
    "section",
    { class: "card stack" },
    h("h2", {}, icon("history"), " Timeline"),
    t.hiddenCount
      ? h(
          "p",
          { class: "small muted" },
          icon("shield"),
          ` Some visits are hidden by the patient (${t.hiddenCount}).`,
        )
      : null,
    t.entries.length
      ? h(
          "ul",
          { class: "me-lines" },
          t.entries.map((e) =>
            h(
              "li",
              { class: "stack", "data-id": e.id },
              h(
                "div",
                { class: "row between" },
                h("span", {}, h("strong", {}, e.date ? labelDate(e.date) : "No date"), ` · ${e.title}`),
                h(
                  "button",
                  {
                    class: "btn ghost",
                    type: "button",
                    onclick: () =>
                      void open({
                        label: e.label.text,
                        sourceKey: e.label.key,
                        quote: null,
                        visitId: e.type === "visit" ? e.id : null,
                        itemId: e.type === "item" ? e.id : null,
                      }),
                  },
                  icon("file"),
                  "Open",
                ),
              ),
              [e.hospital, e.doctor].some(Boolean)
                ? h("p", { class: "small muted" }, [e.hospital, e.doctor].filter(Boolean).join(" · "))
                : null,
              e.summary ? h("p", { class: "small" }, e.summary) : null,
              h(
                "p",
                { class: "row" },
                labelChip(e.label.key, e.label.text),
                e.demo ? h("span", { class: "badge" }, "Demo data") : null,
              ),
            ),
          ),
        )
      : h("p", { class: "muted" }, "Nothing in her shared record yet."),
  );
}
