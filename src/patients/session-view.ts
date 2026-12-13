import { api } from "../lib/api.ts";
import { h, icon } from "../lib/dom.ts";
import { fmtDate, fmtMinutes, fmtTime, joinItems } from "../lib/format.ts";
import {
  durationPhrase,
  formAbbrev,
  frequencyLabel,
  rxDisplayName,
  timingLabel,
} from "../../shared/clinical/readback.ts";
import type { Patient, Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote, RxItem } from "../../shared/schemas/note.ts";
import { OrderStatusLabel, type PatientOrder } from "../../shared/schemas/orders.ts";
import { sessionTitle } from "./session-title.ts";
import { allergyChip, crumbs, facts, kvList, STATUS, tabs } from "./ui.ts";

type VisitReply = { visit: Visit; patient: Patient; note: ConsultationNote; locked: boolean };

/** One value per line: a history, findings, diagnoses. */
const lines = (items: (string | Node)[]): HTMLElement | null =>
  items.length
    ? h(
        "ul",
        { class: "lines" },
        items.map((x) => h("li", {}, x)),
      )
    : null;

/** Nothing written yet: one quiet line in the panel. */
const nothing = (text: string) => h("p", { class: "qnone" }, text);

function vitals(n: ConsultationNote): HTMLElement | null {
  const v = n.findings.vitals;
  const parts: [string, string | null][] = [
    ["BP", v.bpSystolic != null && v.bpDiastolic != null ? `${v.bpSystolic}/${v.bpDiastolic}` : null],
    ["Pulse", v.pulse != null ? `${v.pulse}` : null],
    ["Temp", v.tempValue != null ? `${v.tempValue}°${v.tempUnit ?? ""}` : null],
    ["SpO₂", v.spo2 != null ? `${v.spo2}%` : null],
    ["Weight", v.weightKg != null ? `${v.weightKg} kg` : null],
    ["Sugar", v.sugarMgDl != null ? `${v.sugarMgDl}${v.sugarType ? ` (${v.sugarType})` : ""}` : null],
  ];
  const shown = parts.filter((p): p is [string, string] => p[1] != null);
  return shown.length
    ? h(
        "span",
        { class: "vitals" },
        shown.map(([k, val]) => h("span", {}, `${k} `, h("span", { class: "mono" }, val))),
      )
    : null;
}

function followUpText(n: ConsultationNote): string | null {
  const f = n.plan.followUp;
  if (!f) return null;
  const text = [
    f.afterValue != null && f.afterUnit ? `after ${f.afterValue} ${f.afterUnit}` : null,
    f.condition,
  ]
    .filter(Boolean)
    .join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function summaryPanel(n: ConsultationNote): HTMLElement {
  const empty = !n.chiefComplaint && !n.diagnosis.length && !n.plan.rx.length;
  return h(
    "div",
    { class: "panel" },
    empty
      ? nothing("Nothing recorded yet.")
      : kvList([
          ["Complaint", n.chiefComplaint],
          ["Diagnosis", joinItems(n.diagnosis.map((x) => x.text))],
          ["Medicines", n.plan.rx.length ? n.plan.rx.map((x) => rxDisplayName(x)).join(", ") : null],
          ["Advice", joinItems(n.plan.advice.map((x) => x.text))],
          ["Follow-up", followUpText(n)],
        ]),
  );
}

function recordPanel(n: ConsultationNote): HTMLElement {
  const exam = n.findings.exam.map((e) => `${e.system}: ${e.finding}`);
  if (n.findings.notes) exam.push(n.findings.notes);
  const empty = !n.chiefComplaint && !n.qa.length && !n.diagnosis.length && !exam.length;
  return h(
    "div",
    { class: "panel" },
    empty
      ? nothing("Nothing recorded yet.")
      : kvList([
          ["Complaint", n.chiefComplaint],
          [
            "History",
            lines(n.qa.map((q) => h("span", {}, h("span", { class: "muted" }, q.question), " ", q.answer))),
          ],
          ["Vitals", vitals(n)],
          ["Examination", lines(exam)],
          ["Diagnosis", lines(n.diagnosis.map((x) => `${x.text} (${x.kind.replace("_", " ")})`))],
          [
            "Tests",
            lines(n.plan.investigations.map((i) => `${i.name}${i.urgency === "urgent" ? " (urgent)" : ""}`)),
          ],
          ["Nursing", lines(n.plan.nursing.map((x) => x.details))],
          ["Advice", lines(n.plan.advice.map((x) => x.text))],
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

/** A dose or a pattern is read back aloud, so it is in mono; what was not said is left out. */
const said = (text: string | null | undefined) => (text && text !== "—" ? text : null);

/** One medicine: its name and strength, how to take it, and whether it was read back. */
function rxRow(x: RxItem): HTMLElement {
  const freq = said(frequencyLabel(x));
  const how = [
    said(x.dose) ? h("span", { class: "mono" }, x.dose!) : null,
    x.frequency === "SOS" ? "when needed" : freq ? h("span", { class: "mono" }, freq) : null,
    said(timingLabel(x.timing))?.toLowerCase() ?? null,
    durationPhrase(x),
  ].filter((p) => p !== null);
  const parts = how.flatMap((p, i) => (i ? [", ", p] : [p]));
  return h(
    "li",
    { class: "rxrow" },
    h(
      "span",
      { class: "nm" },
      `${formAbbrev(x.form)} ${rxDisplayName(x)}`.trim(),
      x.strength ? [" ", h("span", { class: "mono" }, x.strength)] : null,
      x.brand ? h("span", { class: "brand" }, ` (${x.brand})`) : null,
    ),
    h(
      "span",
      { class: "st" },
      x.readBack === "confirmed"
        ? h("span", { class: "chip verified" }, icon("check"), "Read back")
        : x.readBack === "skipped"
          ? h("span", { class: "chip warn" }, "Not read back")
          : h("span", { class: "chip ai" }, "Draft"),
    ),
    h("span", { class: "how" }, parts.length ? parts : "Dose not said"),
    x.instructions ? h("span", { class: "how note" }, x.instructions) : null,
  );
}

function rxPanel(v: VisitReply, orders: PatientOrder[]): HTMLElement {
  const rx = v.note.plan.rx;
  return h(
    "div",
    { class: "panel" },
    rx.length ? h("ol", { class: "rx" }, rx.map(rxRow)) : nothing("No medicines were prescribed."),
    h(
      "section",
      { class: "orders", "aria-labelledby": "orders-title" },
      h("h3", { class: "qlabel", id: "orders-title" }, "Pharmacy"),
      orders.length
        ? h(
            "ul",
            { class: "qlist" },
            orders.map((o) =>
              h(
                "li",
                { class: "order" },
                h(
                  "span",
                  { class: "qwho" },
                  h("strong", {}, o.pharmacyName),
                  h("span", { class: "facts" }, `Sent ${fmtDate(o.createdAt)}, ${fmtTime(o.createdAt)}.`),
                  o.missingNames.length
                    ? h("span", { class: "missing" }, `Not available there: ${o.missingNames.join(", ")}.`)
                    : null,
                ),
                h(
                  "span",
                  {
                    class: `chip ${o.status === "declined" ? "danger" : o.status === "collected" ? "verified" : "in_consultation"}`,
                  },
                  OrderStatusLabel[o.status],
                ),
              ),
            ),
          )
        : h("p", { class: "why" }, "Not sent to a pharmacy yet."),
    ),
  );
}

/** `#/session/:id`: one session in three tabs (summary, full record, prescription); print and consult beside. */
export async function render(id: string, tab: string): Promise<HTMLElement> {
  const v = await api<VisitReply>("GET", `/visits/${encodeURIComponent(id)}`);
  const { orders } = await api<{ orders: PatientOrder[] }>(
    "GET",
    `/doctor/visits/${encodeURIComponent(id)}/orders`,
  ).catch(() => ({ orders: [] as PatientOrder[] }));
  const s = v.visit;
  const done = s.status === "done";
  const st = STATUS[s.status];
  const consult = `/consult/?visit=${encodeURIComponent(s.id)}`;
  return h(
    "div",
    { class: "pview" },
    crumbs(
      ["Patients", "#/"],
      [v.patient.name, `#/patient/${encodeURIComponent(v.patient.id)}`],
      fmtDate(s.visitDate),
    ),
    h(
      "header",
      { class: "pstrip" },
      h(
        "span",
        { class: s.status === "in_consultation" ? "token live" : "token" },
        h("small", {}, "TOKEN"),
        h("b", {}, s.tokenNo),
      ),
      h(
        "div",
        {},
        h("h1", { tabindex: "-1" }, sessionTitle(v.note.chiefComplaint, s.status)),
        h(
          "p",
          { class: "facts" },
          h("b", {}, v.patient.name),
          `, ${facts(v.patient)}. ${fmtDate(s.visitDate)}.`,
        ),
      ),
      h("div", { class: "chips2" }, allergyChip(v.patient)),
    ),
    h(
      "div",
      { class: "qgrid" },
      tabs(
        [
          { id: "summary", label: "Summary", icon: "note" },
          { id: "record", label: "Full record", icon: "file" },
          { id: "rx", label: "Prescription", icon: "pill" },
        ],
        tab,
        (t) =>
          t === "summary" ? summaryPanel(v.note) : t === "record" ? recordPanel(v.note) : rxPanel(v, orders),
        // The tab goes in the address, so a reload or a shared link opens the same tab (no new history entry).
        (t) => history.replaceState(history.state, "", `#/session/${encodeURIComponent(id)}?tab=${t}`),
      ),
      h(
        "aside",
        { class: "side-card", "aria-labelledby": "session-title" },
        h("h2", { id: "session-title" }, "Session"),
        kvList([
          ["Status", h("span", { class: `chip ${st.chip}` }, st.label)],
          ["Date", fmtDate(s.visitDate)],
          ["Confirmed", s.confirmedAt ? fmtTime(s.confirmedAt) : null],
          ["Consult", s.durationSeconds != null ? fmtMinutes(s.durationSeconds) : null],
        ]),
        done
          ? [
              h(
                "a",
                { class: "btn primary lg block", href: `/print/?visit=${encodeURIComponent(s.id)}&doc=rx` },
                icon("printer"),
                "Print prescription",
              ),
              h("a", { class: "btn block", href: consult }, icon("stethoscope"), "Open in consult"),
            ]
          : [
              h(
                "a",
                { class: "btn primary lg block", href: consult },
                icon("right"),
                s.status === "waiting" ? "Start consult" : "Continue session",
              ),
              // Safety rule (docs/safety.md): what the consult has written is a draft until the doctor confirms it.
              s.status === "in_consultation"
                ? h(
                    "p",
                    { class: "draft-note" },
                    h("span", { class: "ai-tag" }, "Draft"),
                    "Not confirmed yet.",
                  )
                : null,
            ],
      ),
    ),
  );
}
