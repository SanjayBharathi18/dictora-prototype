import { api, ApiErr } from "../lib/api.ts";
import { h, icon } from "../lib/dom.ts";
import { fmtDate, joinItems } from "../lib/format.ts";
import { toast } from "../lib/toast.ts";
import type { Patient, Visit } from "../../shared/schemas/api.ts";
import type { SessionItem } from "../../shared/schemas/doctor-patients.ts";
import { sessionTitle } from "./session-title.ts";
import { allergyChip, avatar, crumbs, facts, groupPhone, kvList, STATUS } from "./ui.ts";

const MONTH = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: "Asia/Kolkata" });

/** The date block at the start of a session row: "Oct 2026" over "14". */
function when(day: string): HTMLElement {
  const d = new Date(`${day}T00:00:00+05:30`);
  return h(
    "span",
    { class: "when", "aria-label": fmtDate(day) },
    h("small", {}, MONTH.format(d)),
    DAY.format(d),
  );
}

/** One session: the date, what it was about, its state, how many medicines. The whole row opens it. */
function session(s: SessionItem): HTMLElement {
  const st = STATUS[s.visit.status];
  return h(
    "li",
    {},
    h(
      "a",
      { class: "qrow srow", href: `#/session/${encodeURIComponent(s.visit.id)}` },
      when(s.visit.visitDate),
      h(
        "span",
        { class: "qwho" },
        h("span", { class: "nm" }, sessionTitle(s.chiefComplaint, s.visit.status)),
        h(
          "span",
          { class: "facts" },
          s.diagnosis.length ? joinItems(s.diagnosis) : `Token ${s.visit.tokenNo}`,
        ),
      ),
      h("span", { class: `chip ${st.chip}` }, st.label),
      h(
        "span",
        { class: "wait" },
        s.rxCount
          ? `${s.rxCount} ${s.rxCount === 1 ? "medicine" : "medicines"}`
          : s.visit.status === "done"
            ? "No medicines"
            : "",
      ),
    ),
  );
}

/** `#/patient/:id`: who the patient is, every session with them at this hospital (newest first), New session. */
export async function render(id: string): Promise<HTMLElement> {
  const { patient, sessions } = await api<{ patient: Patient; sessions: SessionItem[] }>(
    "GET",
    `/doctor/patients/${encodeURIComponent(id)}`,
  );
  const open = sessions.find((s) => s.visit.status === "waiting" || s.visit.status === "in_consultation");
  const go = h(
    "button",
    { class: "btn primary lg block", type: "button" },
    icon(open ? "right" : "plus"),
    open ? "Continue today's session" : "New session",
  );
  go.addEventListener("click", () => {
    if (go.getAttribute("aria-disabled") === "true") return;
    go.setAttribute("aria-disabled", "true");
    // A new session is a visit in today's queue (the next free token); the consult page opens on it.
    void (open ? Promise.resolve(open.visit) : api<Visit>("POST", "/visits", { patientId: patient.id }))
      .then((v) => (location.href = `/consult/?visit=${encodeURIComponent(v.id)}`))
      .catch((err: unknown) =>
        toast(err instanceof ApiErr ? `${err.message} ${err.hint}`.trim() : "Couldn't open a new session.", {
          tone: "danger",
        }),
      )
      .finally(() => go.removeAttribute("aria-disabled"));
  });
  const first = sessions.at(-1)?.visit.visitDate;
  return h(
    "div",
    { class: "pview" },
    crumbs(["Patients", "#/"], patient.name),
    h(
      "header",
      { class: "pstrip" },
      avatar(patient.name, true),
      h(
        "div",
        {},
        h("h1", { tabindex: "-1" }, patient.name),
        h(
          "p",
          { class: "facts" },
          [facts(patient, true), patient.chronic.join(", ")].filter(Boolean).join(". "),
          ".",
        ),
      ),
      h("div", { class: "chips2" }, allergyChip(patient)),
    ),
    h(
      "div",
      { class: "qgrid" },
      h(
        "section",
        { "aria-labelledby": "sessions-title" },
        h(
          "h2",
          { class: "qlabel", id: "sessions-title" },
          "Sessions ",
          h("span", { class: "qn" }, sessions.length),
        ),
        sessions.length
          ? h("ol", { class: "qlist" }, sessions.map(session))
          : h("p", { class: "qnone" }, "No sessions at this hospital yet."),
      ),
      h(
        "aside",
        { class: "side-card", "aria-labelledby": "patient-title" },
        h("h2", { id: "patient-title" }, "Patient"),
        kvList([
          ["Phone", patient.phone ? h("span", { class: "mono" }, groupPhone(patient.phone)) : "Not given"],
          ["MRN", h("span", { class: "mono" }, patient.mrn)],
          ["ABHA", patient.abhaNumber ? h("span", { class: "mono" }, patient.abhaNumber) : null],
          ["First visit", first ? fmtDate(first) : null],
        ]),
        go,
        open ? h("p", { class: "why" }, `Token ${open.visit.tokenNo} is in today's queue.`) : null,
      ),
    ),
  );
}
