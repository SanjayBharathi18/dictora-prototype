import { api } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { fmtDate, fmtTime, joinItems } from "../lib/format.ts";
import { durationLabel, formAbbrev, rxDisplayName, timingLabel } from "../../shared/clinical/readback.ts";
import type { Patient, Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote, RxItem } from "../../shared/schemas/note.ts";
import { OrderStatusLabel, type PatientOrder } from "../../shared/schemas/orders.ts";
import { sessionTitle } from "./session-title.ts";
import { crumbs, infoList, linkBtn, pageHead, tabs } from "./ui.ts";

type VisitReply = { visit: Visit; patient: Patient; note: ConsultationNote; locked: boolean };

function vitalsText(n: ConsultationNote): string {
  const v = n.findings.vitals;
  return [
    v.bpSystolic != null && v.bpDiastolic != null ? `BP ${v.bpSystolic}/${v.bpDiastolic}` : null,
    v.pulse != null ? `Pulse ${v.pulse}` : null,
    v.tempValue != null ? `Temp ${v.tempValue}°${v.tempUnit ?? ""}` : null,
    v.spo2 != null ? `SpO₂ ${v.spo2}%` : null,
    v.weightKg != null ? `Weight ${v.weightKg} kg` : null,
    v.sugarMgDl != null ? `Sugar ${v.sugarMgDl}${v.sugarType ? ` (${v.sugarType})` : ""}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function followUpText(n: ConsultationNote): string | null {
  const f = n.plan.followUp;
  if (!f) return null;
  return [f.afterValue != null && f.afterUnit ? `after ${f.afterValue} ${f.afterUnit}` : null, f.condition]
    .filter(Boolean)
    .join(", ");
}

const rxHow = (x: RxItem) =>
  [x.dose, x.frequency === "SOS" ? "when needed" : (x.pattern ?? x.frequency), timingLabel(x.timing)]
    .filter((p) => p && p !== "—")
    .join(" · ");

function summaryPanel(n: ConsultationNote): HTMLElement {
  return h(
    "div",
    { class: "card stack" },
    infoList([
      ["Complaint", n.chiefComplaint],
      ["Diagnosis", joinItems(n.diagnosis.map((x) => x.text))],
      ["Advice", joinItems(n.plan.advice.map((x) => x.text))],
      ["Follow-up", followUpText(n)],
      ["Medicines", n.plan.rx.length ? n.plan.rx.map((x) => rxDisplayName(x)).join(", ") : null],
    ]),
    n.diagnosis.length || n.chiefComplaint ? null : h("p", { class: "muted" }, "Nothing recorded yet."),
  );
}

function recordPanel(n: ConsultationNote): HTMLElement {
  return h(
    "div",
    { class: "card stack" },
    infoList([
      ["Complaint", n.chiefComplaint],
      ["History", n.qa.map((q) => `${q.question} ${q.answer}`).join(" · ")],
      ["Vitals", vitalsText(n)],
      [
        "Examination",
        n.findings.exam.map((e) => `${e.system}: ${e.finding}`).join(" · ") || n.findings.notes,
      ],
      ["Diagnosis", n.diagnosis.map((x) => `${x.text} (${x.kind})`).join("; ")],
      [
        "Tests",
        n.plan.investigations.map((i) => `${i.name}${i.urgency === "urgent" ? " (urgent)" : ""}`).join("; "),
      ],
      ["Advice", joinItems(n.plan.advice.map((x) => x.text))],
      ["Follow-up", followUpText(n)],
      [
        "Referral",
        n.plan.referral
          ? `${n.plan.referral.to}${n.plan.referral.reason ? `: ${n.plan.referral.reason}` : ""}`
          : null,
      ],
    ]),
  );
}

function rxPanel(v: VisitReply, orders: PatientOrder[]): HTMLElement {
  const rx = v.note.plan.rx;
  return h(
    "div",
    { class: "stack" },
    v.patient.allergies.length
      ? h("p", { class: "chip danger" }, icon("alert"), `Allergies: ${v.patient.allergies.join(", ")}`)
      : null,
    rx.length
      ? h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "data" },
            h(
              "thead",
              {},
              h(
                "tr",
                {},
                ["Medicine", "How to take", "Duration"].map((t) => h("th", { scope: "col" }, t)),
              ),
            ),
            h(
              "tbody",
              {},
              rx.map((x) =>
                h(
                  "tr",
                  {},
                  h(
                    "td",
                    {},
                    h("strong", {}, `${formAbbrev(x.form)} ${rxDisplayName(x)} ${x.strength ?? ""}`),
                    x.brand ? ` (${x.brand})` : "",
                  ),
                  h(
                    "td",
                    {},
                    rxHow(x),
                    x.instructions ? h("div", { class: "muted small" }, x.instructions) : null,
                  ),
                  h("td", {}, durationLabel(x)),
                ),
              ),
            ),
          ),
        )
      : h("p", { class: "empty" }, "No medicines were prescribed."),
    h(
      "div",
      { class: "card stack" },
      h("strong", {}, "Where the patient sent it"),
      orders.length
        ? orders.map((o) =>
            h(
              "p",
              {},
              `${o.pharmacyName} · ${fmtDate(o.createdAt)} ${fmtTime(o.createdAt)} · `,
              h("span", { class: "chip" }, OrderStatusLabel[o.status]),
              o.missingNames.length ? ` Not available: ${o.missingNames.join(", ")}` : "",
            ),
          )
        : h("p", { class: "muted" }, "Not sent to a pharmacy yet."),
    ),
  );
}

/** `#/session/:id`: one session in three tabs (summary, full record, prescription), and the print link. */
export async function render(main: HTMLElement, id: string, tab: string): Promise<void> {
  const v = await api<VisitReply>("GET", `/visits/${encodeURIComponent(id)}`);
  const { orders } = await api<{ orders: PatientOrder[] }>(
    "GET",
    `/doctor/visits/${encodeURIComponent(id)}/orders`,
  ).catch(() => ({ orders: [] as PatientOrder[] }));
  const done = v.visit.status === "done";
  replace(
    main,
    h(
      "div",
      { class: "stack" },
      crumbs(["Patients", "#/"], [v.patient.name, `#/patient/${v.patient.id}`], fmtDate(v.visit.visitDate)),
      pageHead(
        sessionTitle(v.note.chiefComplaint, v.visit.status),
        `${v.patient.name} · ${fmtDate(v.visit.visitDate)} · Token ${v.visit.tokenNo}`,
        linkBtn(
          `/consult/?visit=${v.visit.id}`,
          done ? "Open in consult" : "Continue session",
          "stethoscope",
        ),
        done ? linkBtn(`/print/?visit=${v.visit.id}&doc=rx`, "Print prescription", "printer") : null,
      ),
      done
        ? null
        : h("p", { class: "chip waiting" }, "This session is not confirmed yet. What is shown is a draft."),
      tabs(
        [
          { id: "summary", label: "Summary" },
          { id: "record", label: "Full record" },
          { id: "rx", label: "Prescription" },
        ],
        tab,
        (t) =>
          t === "summary" ? summaryPanel(v.note) : t === "record" ? recordPanel(v.note) : rxPanel(v, orders),
      ),
    ),
  );
}
