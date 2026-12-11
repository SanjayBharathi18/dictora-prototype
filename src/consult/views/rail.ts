import { h, icon, replace } from "../../lib/dom.ts";
import { fmtDate, fmtTime, sexLabel } from "../../lib/format.ts";
import { languageName, nativeName } from "../../../shared/i18n/languages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";

/** The patient card beside the steps: allergies, chronic conditions and the last visit. */
export function renderRail(el: HTMLElement, s: State, hd: Handlers): void {
  const p = s.patient;
  const lv = s.lastVisit;
  replace(
    el,
    h(
      "div",
      { class: "patient-card" },
      h(
        "div",
        { class: "row between" },
        h("span", { class: "token big" }, `#${s.visit.tokenNo}`),
        s.locked && s.visit.confirmedAt
          ? h(
              "span",
              { class: "chip verified", title: "Confirmed by the doctor" },
              icon("checkCircle"),
              `Doctor-verified · ${fmtTime(s.visit.confirmedAt)}`,
            )
          : null,
      ),
      // Autosave failed: say so until a save succeeds (BUG-023).
      s.ui.unsaved ? h("p", { class: "chip warn unsaved", role: "status" }, s.ui.unsaved) : null,
      h("h1", { class: "patient-name" }, p.name),
      h(
        "p",
        { class: "muted" },
        `${p.ageYears ?? "—"} y · ${sexLabel(p.sex)} · ${nativeName(p.preferredLanguage)} (${languageName(p.preferredLanguage)})`,
      ),
      h("p", { class: "faint" }, `${p.mrn}${p.phone ? ` · ☎ ••••${p.phone.slice(-5)}` : ""}`),
      h(
        "div",
        { class: "rail-block" },
        h("p", { class: "eyebrow" }, "Allergies"),
        p.allergies.length
          ? h(
              "div",
              { class: "chips" },
              p.allergies.map((a) => h("span", { class: "chip danger" }, icon("octagon"), a.toUpperCase())),
            )
          : h("p", { class: "faint" }, "None recorded"),
      ),
      p.chronic.length
        ? h(
            "div",
            { class: "rail-block" },
            h("p", { class: "eyebrow" }, "Chronic"),
            h(
              "div",
              { class: "chips" },
              p.chronic.map((c) => h("span", { class: "chip" }, c)),
            ),
          )
        : null,
      h(
        "div",
        { class: "rail-block" },
        h("p", { class: "eyebrow" }, "Last visit"),
        lv
          ? h(
              "div",
              { class: "last-visit" },
              h("p", {}, h("strong", {}, fmtDate(lv.date)), ` · ${lv.diagnosis.join("; ") || "—"}`),
              h(
                "ul",
                {},
                lv.rx.map((r) => h("li", {}, r)),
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
                    h(
                      "button",
                      { class: "btn sm", type: "button", onclick: () => hd.repeatRx() },
                      icon("history"),
                      "Repeat Rx",
                    ),
                  ),
              h("p", { class: "faint small" }, "Say “Dictora, what did we give last time?”"),
            )
          : h("p", { class: "faint" }, "First visit"),
      ),
    ),
  );
}
