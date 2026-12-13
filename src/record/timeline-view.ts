import { h, icon } from "../lib/dom.ts";
import { labelDate } from "../../shared/record/provenance.ts";
import type { SharedTimeline } from "../../shared/schemas/record.ts";
import { provenance, type OpenSource } from "./source.ts";

/** "2026-10-14" → a tile of "14" over "Oct 2026", in the record's own date words (labelDate); else as given. */
function dayTile(date: string | null): HTMLElement {
  const words = date ? labelDate(date) : "";
  const m = /^(\d{1,2}) (.+)$/.exec(words);
  if (!m) return h("span", { class: "rec-day" }, h("b", {}, "?"), h("small", {}, date ?? "No date"));
  return h(
    "span",
    { class: "rec-day", title: words },
    h("b", { class: "mono" }, m[1]!),
    h("small", {}, m[2]!),
  );
}

/**
 * Her timeline as the doctor may see it: confirmed visits at every hospital and her record items,
 * newest first, each with its source label; what she hid is left out and only counted. A row opens its
 * source: the visit as confirmed, or the item with its file.
 */
export function timelineView(t: SharedTimeline, open: OpenSource): HTMLElement {
  const demo = t.entries.filter((e) => e.demo).length;
  // The header says "Demo data" for the page; a row says it only when demo and real entries mix.
  const markEach = demo > 0 && demo < t.entries.length;
  return h(
    "div",
    { class: "rec-timeline" },
    h(
      "div",
      { class: "row-h" },
      h("h2", { id: "timeline-title" }, "Timeline"),
      t.hiddenCount
        ? h(
            "span",
            { class: "badge", title: "She chose to hide these from doctors she shares with" },
            icon("eyeOff"),
            `${t.hiddenCount} hidden by her`,
          )
        : null,
    ),
    t.entries.length
      ? h(
          "ol",
          { class: "rx rec-tl", "aria-labelledby": "timeline-title" },
          t.entries.map((e) =>
            h(
              "li",
              { "data-id": e.id },
              h(
                "button",
                {
                  type: "button",
                  class: "rxrow rec-tl-row",
                  onclick: () =>
                    void open({
                      label: e.label.text,
                      sourceKey: e.label.key,
                      quote: null,
                      visitId: e.type === "visit" ? e.id : null,
                      itemId: e.type === "item" ? e.id : null,
                    }),
                },
                dayTile(e.date),
                h(
                  "span",
                  { class: "rec-tl-main" },
                  h("span", { class: "nm" }, e.title),
                  [e.hospital, e.doctor].some(Boolean)
                    ? h("span", { class: "how" }, [e.hospital, e.doctor].filter(Boolean).join(", "))
                    : null,
                  h(
                    "span",
                    { class: "rec-it-src" },
                    provenance(e.label.key, e.label.text),
                    markEach && e.demo ? h("span", { class: "badge" }, "Demo data") : null,
                  ),
                ),
                h(
                  "span",
                  { class: "rec-tl-open" },
                  h("span", { class: "visually-hidden" }, "Open"),
                  icon("chevron"),
                ),
              ),
            ),
          ),
        )
      : h("p", { class: "rec-none" }, "Nothing in her shared record yet."),
  );
}
