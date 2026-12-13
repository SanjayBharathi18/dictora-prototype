import { h, icon, replace } from "../../lib/dom.ts";
import { fmtDate, fmtTime } from "../../lib/format.ts";
import { languageName, nativeName } from "../../../shared/i18n/languages.ts";
import { rxBrief } from "../../../shared/clinical/rx-brief.ts";
import type { RxItem } from "../../../shared/schemas/note.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { keepParts } from "./brief.ts";

/*
 * The last visit opens in a popover. It lives outside the strip, which is drawn again on every change: a popover
 * taken out of the page closes, and this one must stay open while the doctor reads it.
 */
let lastVisitPop: HTMLElement | null = null;
function popover(): HTMLElement {
  if (!lastVisitPop) {
    lastVisitPop = h("div", {
      id: "last-visit",
      class: "lv-pop",
      popover: "auto",
      "aria-labelledby": "lv-title",
    });
    document.body.append(lastVisitPop);
  }
  return lastVisitPop;
}

function renderLastVisit(s: State, hd: Handlers): void {
  const lv = s.lastVisit;
  if (!lv) return;
  replace(
    popover(),
    h("h2", { id: "lv-title" }, `Last visit, ${fmtDate(lv.date)}`),
    h(
      "dl",
      {},
      h("dt", {}, "Diagnosis"),
      h("dd", {}, lv.diagnosis.join("; ") || "Not recorded"),
      h("dt", {}, "Medicines"),
      h(
        "dd",
        {},
        lv.rxItems.length
          ? h(
              "ul",
              { class: "lv-rx" },
              (lv.rxItems as RxItem[]).map((r) => h("li", { class: "mono" }, keepParts(rxBrief(r)))),
            )
          : "None",
      ),
    ),
    s.locked
      ? null
      : h(
          "div",
          { class: "row" },
          h(
            "button",
            { class: "btn sm", type: "button", onclick: () => hd.lastVisit() },
            icon("volume"),
            "Read out",
          ),
          lv.rxItems.length
            ? h(
                "button",
                { class: "btn sm", type: "button", onclick: () => hd.repeatRx() },
                icon("history"),
                "Repeat these medicines",
              )
            : null,
        ),
    h("p", { class: "faint small" }, "Or say “Dictora, what did we give last time?”"),
  );
}

/** "38, man" or "72, woman"; what is not recorded is left out. */
function ageSex(p: State["patient"]): string {
  const sex = p.sex === "M" ? "man" : p.sex === "F" ? "woman" : null;
  return [p.ageYears != null ? String(p.ageYears) : null, sex].filter(Boolean).join(", ");
}

/** The patient strip over every step: who is in the chair, their language, allergies, and whether they have been before. */
export function renderStrip(el: HTMLElement, s: State, hd: Handlers): void {
  const p = s.patient;
  const lv = s.lastVisit;
  const lang = p.preferredLanguage;
  renderLastVisit(s, hd);
  const who = ageSex(p);
  replace(
    el,
    h(
      "span",
      { class: "token live", role: "img", "aria-label": `Token ${s.visit.tokenNo}` },
      h("small", { "aria-hidden": "true" }, "TOKEN"),
      h("b", { "aria-hidden": "true" }, String(s.visit.tokenNo)),
    ),
    h(
      "div",
      { class: "pwho" },
      h("h1", {}, p.name),
      h(
        "p",
        { class: "facts" },
        `${who ? `${who}, s` : "S"}peaks ${languageName(lang)}`,
        lang === "en-IN"
          ? null
          : [" ", h("span", { class: "native", lang: lang.slice(0, 2) }, nativeName(lang))],
        ".",
        p.chronic.length ? ` ${p.chronic.join(", ")}.` : null,
      ),
    ),
    h(
      "div",
      { class: "chips2" },
      // Autosave failed: say so until a save succeeds.
      s.ui.unsaved ? h("p", { class: "chip warn", role: "status" }, icon("alert"), s.ui.unsaved) : null,
      p.allergies.length
        ? p.allergies.map((a) =>
            h("span", { class: "chip danger" }, icon("alert", { fill: true }), `Allergy: ${a}`),
          )
        : h("span", { class: "chip" }, "No allergies recorded"),
      lv
        ? h(
            "button",
            {
              class: "chip lv-btn",
              type: "button",
              popovertarget: "last-visit",
              "aria-label": `Returning patient. Last visit ${fmtDate(lv.date)}: open it`,
            },
            icon("history"),
            `Last visit ${fmtDate(lv.date)}`,
          )
        : h("span", { class: "chip" }, "First visit"),
      s.locked && s.visit.confirmedAt
        ? h(
            "span",
            { class: "chip verified", title: "Confirmed and signed by the doctor" },
            icon("check"),
            `Doctor-verified ${fmtTime(s.visit.confirmedAt)}`,
          )
        : null,
      h("span", { class: "mrn mono", title: "Medical record number" }, p.mrn),
    ),
  );
}
