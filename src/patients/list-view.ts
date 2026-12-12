import { api } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { fmtDate, sexLabel } from "../lib/format.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { PatientListItem } from "../../shared/schemas/doctor-patients.ts";
import { pageHead } from "./ui.ts";

/** `#/`: this hospital's patients, last visit first, with a search by name, phone or MRN. */
export async function render(main: HTMLElement): Promise<void> {
  const list = h("div", { class: "table-wrap" });
  const search = h("input", {
    type: "search",
    placeholder: "Search by name, phone or MRN",
    "aria-label": "Search patients",
    autocomplete: "off",
  });
  let turn = 0;
  const load = async () => {
    const mine = ++turn;
    const q = search.value.trim();
    const { patients } = await api<{ patients: PatientListItem[] }>(
      "GET",
      `/doctor/patients${q ? `?q=${encodeURIComponent(q)}` : ""}`,
    );
    if (mine !== turn) return;
    replace(
      list,
      patients.length
        ? h(
            "table",
            { class: "data" },
            h(
              "thead",
              {},
              h(
                "tr",
                {},
                ["Patient", "Age · Sex", "Language", "Last visit", "Sessions", ""].map((t) =>
                  h("th", { scope: "col" }, t),
                ),
              ),
            ),
            h(
              "tbody",
              {},
              patients.map(({ patient: p, sessions, lastVisitDate, inQueueToday }) =>
                h(
                  "tr",
                  {},
                  h(
                    "td",
                    {},
                    // A gap between the name and its chip, and between the chip and the button (BUG-175).
                    h(
                      "div",
                      { class: "row tight" },
                      h("a", { href: `#/patient/${p.id}` }, h("strong", {}, p.name)),
                      p.allergies.length
                        ? h(
                            "span",
                            { class: "chip danger" },
                            icon("alert"),
                            `Allergy: ${p.allergies.join(", ")}`,
                          )
                        : null,
                    ),
                  ),
                  h("td", { class: "keep" }, `${p.ageYears ?? "—"} · ${sexLabel(p.sex)}`),
                  h("td", {}, languageName(p.preferredLanguage)),
                  h("td", { class: "keep" }, lastVisitDate ? fmtDate(lastVisitDate) : "—"),
                  h("td", {}, sessions),
                  h(
                    "td",
                    {},
                    h(
                      "div",
                      { class: "row tight end" },
                      inQueueToday ? h("span", { class: "chip waiting" }, "In queue today") : null,
                      h("a", { class: "btn sm", href: `#/patient/${p.id}` }, "Open"),
                    ),
                  ),
                ),
              ),
            ),
          )
        : h("p", { class: "empty" }, q ? "No patient matches that." : "No patients yet."),
    );
  };
  let timer = 0;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void load(), 250);
  });
  replace(
    main,
    h(
      "div",
      { class: "stack" },
      pageHead("Patients", "Everyone seen at this hospital. Open one to see every session."),
      h("div", { class: "card stack" }, h("label", { class: "field" }, "Find a patient", search), list),
    ),
  );
  await load();
}
