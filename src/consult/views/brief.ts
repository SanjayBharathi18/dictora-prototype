import { h, icon } from "../../lib/dom.ts";
import { fmtDate } from "../../lib/format.ts";
import { rxBrief } from "../../../shared/clinical/rx-brief.ts";
import { languageName, nativeName } from "../../../shared/i18n/languages.ts";
import type { RxItem } from "../../../shared/schemas/note.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { cap, kv, possessive, rowH, src } from "./parts.ts";

/**
 * A last-visit medicine: the name may wrap, but its strength, pattern and duration each stay on one line
 * ("1-1-1" never breaks after a hyphen, "10" never leaves "days").
 */
export function keepParts([name, ...rest]: string[]): (string | HTMLElement)[] {
  return [name ?? "", ...rest.flatMap((p) => [" ", h("span", { class: "nowrap" }, p)])];
}

/**
 * The patient's record in brief, on the right while consent is asked and before anything is written up: allergies,
 * conditions, the last visit here with its medicines, and the language. What the doctor needs before the first
 * question, from what is on file.
 */
export function brief(s: State, hd: Handlers, note: string): HTMLElement[] {
  const p = s.patient;
  const lv = s.lastVisit;
  const lang = p.preferredLanguage;
  const none = h("span", { class: "faint" }, "None recorded");
  return [
    rowH(`${cap(possessive(s))} record, in brief`, "h-brief"),
    kv([
      [
        "Allergy",
        p.allergies.length
          ? [h("b", { class: "danger-text" }, p.allergies.join(", ")), h("br"), src("file", "On file")]
          : none,
      ],
      [
        "Conditions",
        p.chronic.length
          ? h("span", {}, p.chronic.join(", "))
          : h("span", { class: "faint" }, "None recorded"),
      ],
      lv
        ? [
            "Last visit",
            [
              h("span", {}, lv.diagnosis.join("; ") || "No diagnosis recorded"),
              h("br"),
              src("calendar", `${fmtDate(lv.date)}, this clinic`),
            ],
          ]
        : ["Last visit", h("span", { class: "faint" }, "First visit here")],
      lv && lv.rxItems.length
        ? [
            "Medicines",
            [
              h(
                "ul",
                { class: "lv-rx" },
                (lv.rxItems as RxItem[]).map((r) => h("li", { class: "mono" }, keepParts(rxBrief(r)))),
              ),
              s.locked
                ? null
                : h(
                    "div",
                    { class: "kv-actions" },
                    h(
                      "button",
                      { class: "btn sm", type: "button", onclick: () => hd.repeatRx() },
                      icon("history"),
                      "Repeat these medicines",
                    ),
                    h(
                      "button",
                      { class: "btn sm outline", type: "button", onclick: () => hd.lastVisit() },
                      icon("volume"),
                      "Read out",
                    ),
                  ),
            ],
          ]
        : null,
      [
        "Speaks",
        [
          h("span", {}, languageName(lang)),
          lang === "en-IN" ? null : " ",
          lang === "en-IN" ? null : h("span", { class: "faint", lang: lang.slice(0, 2) }, nativeName(lang)),
        ],
      ],
    ]),
    h("p", { class: "why" }, note),
  ];
}
