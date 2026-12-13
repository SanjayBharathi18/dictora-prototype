import { api } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { fmtDate } from "../lib/format.ts";
import type { PatientListItem } from "../../shared/schemas/doctor-patients.ts";
import { istDay } from "../../shared/time/days.ts";
import { avatar, facts } from "./ui.ts";

/** One patient: the tile, who, the allergy flag, how many sessions. The whole row opens her page. */
function row({ patient: p, sessions, lastVisitDate, inQueueToday }: PatientListItem): HTMLElement {
  const when = inQueueToday
    ? "In the queue today."
    : lastVisitDate === istDay()
      ? "Seen today."
      : lastVisitDate
        ? `Last visit ${fmtDate(lastVisitDate)}.`
        : "No visits yet.";
  return h(
    "li",
    {},
    h(
      "a",
      { class: "qrow prow", href: `#/patient/${encodeURIComponent(p.id)}` },
      avatar(p.name),
      h(
        "span",
        { class: "qwho" },
        h("span", { class: "nm" }, p.name),
        h("span", { class: "facts" }, `${facts(p)}. ${when}`),
      ),
      p.allergies.length
        ? h("span", { class: "chip danger" }, icon("alert"), `Allergy: ${p.allergies.join(", ")}`)
        : h("span", { "aria-hidden": "true" }),
      h("span", { class: "wait" }, `${sessions} ${sessions === 1 ? "session" : "sessions"}`),
    ),
  );
}

/** `#/`: this hospital's patients, last visit first, with a search by name, phone or MRN. */
export async function render(hospital: string): Promise<HTMLElement> {
  const search = h("input", {
    type: "search",
    placeholder: "Search by name, phone or MRN",
    "aria-label": "Search patients by name, phone or MRN",
    autocomplete: "off",
    spellcheck: "false",
  });
  const line = h("p", { role: "status" });
  const list = h(
    "ol",
    { class: "qlist", "aria-hidden": "true" },
    [0, 1, 2, 3].map(() => h("li", { class: "skel qskel" })),
  );
  const holder = h("div", { class: "plist" }, list);
  let turn = 0;
  const load = async () => {
    const mine = ++turn;
    const q = search.value.trim();
    const { patients } = await api<{ patients: PatientListItem[] }>(
      "GET",
      `/doctor/patients${q ? `?q=${encodeURIComponent(q)}` : ""}`,
    );
    if (mine !== turn) return;
    const n = patients.length;
    replace(
      line,
      q
        ? `${n ? n : "No"} ${n === 1 ? "patient matches" : "patients match"} “${q}”.`
        : n
          ? [h("b", {}, n), ` ${n === 1 ? "patient" : "patients"} at ${hospital}. The latest first.`]
          : `No patients at ${hospital} yet.`,
    );
    replace(
      holder,
      n
        ? h("ol", { class: "qlist" }, patients.map(row))
        : h(
            "p",
            { class: "qnone" },
            q
              ? "Try part of the name, the last digits of the phone, or the MRN."
              : "A patient appears here after their first visit. Add one by voice on the queue.",
          ),
    );
  };
  let timer = 0;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void load(), 250);
  });
  const view = h(
    "div",
    { class: "pview" },
    h("section", { class: "dgreet" }, h("h1", { tabindex: "-1" }, "Patients"), line),
    h("div", { class: "pgrid" }, h("label", { class: "psearch" }, icon("search"), search), holder),
  );
  await load();
  return view;
}
