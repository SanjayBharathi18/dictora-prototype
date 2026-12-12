import { api } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { fmtDate, sexLabel } from "../lib/format.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { Patient, Visit } from "../../shared/schemas/api.ts";
import type { SessionItem } from "../../shared/schemas/doctor-patients.ts";
import { sessionTitle } from "./session-title.ts";
import { crumbs, pageHead } from "./ui.ts";

const STATUS: Record<Visit["status"], string> = {
  waiting: "Waiting",
  in_consultation: "In consultation",
  done: "Confirmed",
  no_show: "Did not come",
};

/** `#/patient/:id`: who the patient is, and every session with them at this hospital, newest first. */
export async function render(main: HTMLElement, id: string): Promise<void> {
  const { patient, sessions } = await api<{ patient: Patient; sessions: SessionItem[] }>(
    "GET",
    `/doctor/patients/${encodeURIComponent(id)}`,
  );
  const open = sessions.find((s) => s.visit.status === "waiting" || s.visit.status === "in_consultation");
  const newSession = h(
    "button",
    { class: "btn primary", type: "button" },
    icon("plus"),
    open ? "Continue today's session" : "New session",
  );
  newSession.addEventListener("click", () => {
    newSession.disabled = true;
    // A new session is a visit in today's queue; the consult page opens on it.
    void (open ? Promise.resolve(open.visit) : api<Visit>("POST", "/visits", { patientId: patient.id }))
      .then((v) => (location.href = `/consult/?visit=${v.id}`))
      .finally(() => (newSession.disabled = false));
  });
  replace(
    main,
    h(
      "div",
      { class: "stack" },
      crumbs(["Patients", "#/"], patient.name),
      pageHead(
        patient.name,
        `${patient.ageYears ?? "—"} · ${sexLabel(patient.sex)} · ${languageName(patient.preferredLanguage)}${patient.phone ? ` · ${patient.phone}` : ""}`,
        newSession,
      ),
      h(
        "div",
        { class: "card row wrap" },
        patient.allergies.length
          ? h("span", { class: "chip danger" }, icon("alert"), `Allergies: ${patient.allergies.join(", ")}`)
          : h("span", { class: "chip" }, "No known allergies"),
        patient.chronic.map((c) => h("span", { class: "chip info" }, c)),
      ),
      h("h2", {}, `Sessions (${sessions.length})`),
      h(
        "ol",
        { class: "timeline" },
        sessions.map((s) =>
          h(
            "li",
            {},
            h("span", { class: "when" }, fmtDate(s.visit.visitDate)),
            h(
              "a",
              { class: "card stack tl-card", href: `#/session/${s.visit.id}` },
              h("strong", {}, sessionTitle(s.chiefComplaint, s.visit.status)),
              s.diagnosis.length ? h("span", { class: "muted" }, s.diagnosis.join(" · ")) : null,
              h(
                "span",
                { class: "row small faint" },
                h("span", { class: `chip ${s.visit.status}` }, STATUS[s.visit.status]),
                `${s.rxCount} medicine${s.rxCount === 1 ? "" : "s"}`,
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
