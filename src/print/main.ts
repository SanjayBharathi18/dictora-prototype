import "@fontsource-variable/inter";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";
import QRCode from "qrcode";
import { api } from "../lib/api.ts";
import { $, h, param, replace } from "../lib/dom.ts";
import { fmtDate, fmtTime, maskPhone, sexLabel } from "../lib/format.ts";
import type { AppConfig, LastVisit, Patient, Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";
import { durationLabel, formAbbrev, rxDisplayName, timingLabel } from "../../shared/clinical/readback.ts";
import { languageName } from "../../shared/i18n/languages.ts";

type Loaded = {
  visit: Visit;
  patient: Patient;
  lastVisit: LastVisit | null;
  note: ConsultationNote;
  locked: boolean;
};

const visitId = param("visit") ?? "";
const doc = param("doc") ?? "rx";
const [cfg, data] = await Promise.all([
  api<AppConfig>("GET", "/config"),
  api<Loaded>("GET", `/visits/${visitId}`),
]);
const { visit, patient, note } = data;
const dateKey = visit.visitDate.replaceAll("-", "");
const ids = {
  rx: `RX-${dateKey}-${String(visit.tokenNo).padStart(3, "0")}`,
  lab: `LAB-${dateKey}-${String(visit.tokenNo).padStart(3, "0")}`,
  nursing: `NUR-${dateKey}-${String(visit.tokenNo).padStart(3, "0")}`,
};
const shareUrl = visit.shareCode ? `${location.origin}/patient/?code=${visit.shareCode}` : null;
const qr = shareUrl ? await QRCode.toDataURL(shareUrl, { margin: 0, width: 200 }) : null;
const when = visit.confirmedAt
  ? `${fmtDate(visit.confirmedAt)} · ${fmtTime(visit.confirmedAt)}`
  : fmtDate(visit.visitDate);

const docs: [string, string, boolean][] = [
  ["rx", "Prescription", true],
  ["lab", "Lab / scan slip", note.plan.investigations.length > 0],
  ["nursing", "Nursing orders", note.plan.nursing.length > 0],
  ["patient", "Patient sheet", true],
];
replace(
  $("#doc-switch"),
  docs
    .filter(([, , show]) => show)
    .map(([id, label]) =>
      h(
        "button",
        {
          type: "button",
          "aria-pressed": String(id === doc),
          onclick: () => (location.href = `/print/?visit=${visitId}&doc=${id}`),
        },
        label,
      ),
    ),
);
$("#print-btn").addEventListener("click", () => {
  void api("POST", `/visits/${visitId}/audit`, { type: "print", payload: { doc } }).catch(() => undefined);
  window.print();
});

function header(title: string | null, id: string): HTMLElement {
  return h(
    "header",
    { class: "doc-head" },
    h(
      "div",
      {},
      h("p", { class: "clinic" }, cfg.clinic.name.toUpperCase()),
      h("p", {}, `${cfg.clinic.department} · ${cfg.clinic.address} · ${cfg.clinic.phone}`),
      h(
        "p",
        { class: "doctor" },
        `${cfg.doctor.name}, ${cfg.doctor.qualification} · Reg. ${cfg.doctor.regNo}`,
      ),
    ),
    h(
      "div",
      { class: "doc-id" },
      title ? h("p", { class: "doc-title" }, title) : null,
      h("p", {}, id),
      h("p", {}, when),
      h("p", { class: "token-print" }, `Token ${visit.tokenNo}`),
    ),
  );
}

function patientLine(): HTMLElement {
  return h(
    "section",
    { class: "pt-line" },
    h(
      "p",
      {},
      h("strong", {}, patient.name),
      ` · ${patient.ageYears ?? "—"} y · ${sexLabel(patient.sex)} · MRN ${patient.mrn} · ☎ ${maskPhone(patient.phone)}`,
    ),
    h(
      "p",
      {},
      `ABHA: ${patient.abhaNumber ?? "—"}`,
      " · ",
      h(
        "strong",
        {},
        `Allergies: ${patient.allergies.length ? patient.allergies.join(", ").toUpperCase() : "None recorded"}`,
      ),
    ),
  );
}

function footer(id: string): HTMLElement {
  return h(
    "footer",
    { class: "doc-foot" },
    h("p", {}, "Doctor-verified record. AI-assisted transcription."),
    h("p", {}, `Dictora · ${id}`),
  );
}

function signature(): HTMLElement {
  return h(
    "div",
    { class: "sign" },
    h("div", { class: "sign-line" }),
    h("p", {}, `${cfg.doctor.name} (signature)`),
  );
}

const v = note.findings.vitals;
const vitals = [
  v.bpSystolic != null ? `BP ${v.bpSystolic}/${v.bpDiastolic}` : null,
  v.pulse != null ? `Pulse ${v.pulse}` : null,
  v.tempValue != null ? `Temp ${v.tempValue} °${v.tempUnit ?? "F"}` : null,
  v.spo2 != null ? `SpO2 ${v.spo2}%` : null,
  v.respRate != null ? `RR ${v.respRate}` : null,
  v.weightKg != null ? `Wt ${v.weightKg} kg` : null,
  v.sugarMgDl != null
    ? `${v.sugarType === "fasting" ? "FBS" : v.sugarType === "pp" ? "PPBS" : "RBS"} ${v.sugarMgDl}`
    : null,
].filter(Boolean);

function rxSheet(): HTMLElement {
  return h(
    "article",
    { class: "sheet a5" },
    header(null, ids.rx),
    patientLine(),
    h(
      "section",
      { class: "clinical" },
      note.chiefComplaint ? h("p", {}, h("b", {}, "C/O "), note.chiefComplaint) : null,
      vitals.length || note.findings.exam.length
        ? h(
            "p",
            {},
            h("b", {}, "O/E "),
            [vitals.join(" · "), note.findings.exam.map((e) => e.finding).join("; ")]
              .filter(Boolean)
              .join(" — "),
          )
        : null,
      note.diagnosis.length
        ? h(
            "p",
            {},
            h("b", {}, "Dx "),
            note.diagnosis
              .map((d) =>
                d.kind === "rule_out"
                  ? `R/O ${d.text}`
                  : d.kind === "differential"
                    ? `DD ${d.text}`
                    : `${d.text}${d.kind === "provisional" ? " (provisional)" : ""}`,
              )
              .join("; "),
          )
        : null,
    ),
    h("p", { class: "rx-symbol" }, "℞"),
    h(
      "table",
      { class: "print-rx" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          ["#", "Medicine", "Dose", "When", "Food", "Duration"].map((t) => h("th", {}, t)),
        ),
      ),
      h(
        "tbody",
        {},
        note.plan.rx.map((rx, i) =>
          h(
            "tr",
            {},
            h("td", {}, i + 1),
            h(
              "td",
              {},
              h("strong", {}, `${formAbbrev(rx.form)} ${rxDisplayName(rx)} ${rx.strength ?? ""}`.trim()),
              rx.brand ? h("span", { class: "brand" }, ` (${rx.brand})`) : null,
              rx.route && ["IM", "IV", "SC"].includes(rx.route) ? ` ${rx.route}` : null,
              rx.instructions ? h("div", { class: "instr" }, rx.instructions) : null,
            ),
            h("td", {}, rx.dose ?? "—"),
            h(
              "td",
              { class: "num" },
              rx.frequency === "SOS"
                ? "When needed"
                : rx.frequency === "STAT"
                  ? "Stat"
                  : (rx.pattern ?? rx.frequency ?? "—"),
            ),
            h("td", {}, timingLabel(rx.timing)),
            h("td", {}, durationLabel(rx)),
          ),
        ),
      ),
    ),
    h("p", { class: "legend" }, "When: 1-0-1 = morning – afternoon – night"),
    note.plan.investigations.length
      ? h(
          "p",
          {},
          h("b", {}, "Investigations: "),
          note.plan.investigations.map((x) => x.name).join(" · "),
          " (see lab slip)",
        )
      : null,
    note.plan.advice.length
      ? h("p", {}, h("b", {}, "Advice: "), note.plan.advice.map((x) => x.text).join(" · "))
      : null,
    note.plan.followUp
      ? h(
          "p",
          {},
          h("b", {}, "Follow-up: "),
          note.plan.followUp.afterValue != null
            ? `after ${note.plan.followUp.afterValue} ${note.plan.followUp.afterUnit}`
            : "",
          note.plan.followUp.condition ? `; ${note.plan.followUp.condition.toLowerCase()}` : "",
        )
      : null,
    note.plan.referral
      ? h(
          "p",
          {},
          h("b", {}, "Referral: "),
          `${note.plan.referral.to}${note.plan.referral.reason ? ` — ${note.plan.referral.reason}` : ""}`,
        )
      : null,
    h(
      "div",
      { class: "sheet-bottom" },
      qr
        ? h(
            "figure",
            { class: "qr" },
            h("img", { src: qr, alt: "QR: take-home instructions" }),
            h("figcaption", {}, "Scan to hear instructions"),
          )
        : h("span"),
      signature(),
    ),
    footer(ids.rx),
  );
}

function labSheet(): HTMLElement {
  return h(
    "article",
    { class: "sheet a5" },
    header("LAB / IMAGING REQUISITION", ids.lab),
    patientLine(),
    h(
      "p",
      {},
      h("b", {}, "Clinical note: "),
      [
        note.chiefComplaint,
        note.diagnosis.length ? `Dx: ${note.diagnosis.map((d) => d.text).join("; ")}` : null,
      ]
        .filter(Boolean)
        .join(". ") || "—",
    ),
    h(
      "table",
      { class: "print-rx" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          ["#", "Test", "Type", "Urgency", "Notes"].map((t) => h("th", {}, t)),
        ),
      ),
      h(
        "tbody",
        {},
        note.plan.investigations.map((x, i) =>
          h(
            "tr",
            {},
            h("td", {}, i + 1),
            h("td", {}, h("strong", {}, x.name)),
            h(
              "td",
              {},
              x.category === "imaging"
                ? "Imaging"
                : x.category === "cardiac"
                  ? "Cardiac"
                  : x.category === "lab"
                    ? "Lab"
                    : "Other",
            ),
            h("td", {}, x.urgency === "urgent" ? "URGENT" : "Routine"),
            h("td", {}, x.specifics ?? ""),
          ),
        ),
      ),
    ),
    h("p", { class: "fill" }, "Sample collected by: ____________________   Time: __________"),
    h("div", { class: "sheet-bottom" }, h("span"), signature()),
    footer(ids.lab),
  );
}

function nursingSheet(): HTMLElement {
  return h(
    "article",
    { class: "sheet a5" },
    header("NURSING ORDERS", ids.nursing),
    patientLine(),
    h(
      "ol",
      { class: "nursing-list" },
      note.plan.nursing.map((n) =>
        h(
          "li",
          {},
          h("span", { class: "box" }, "☐"),
          h("strong", {}, n.details),
          h("span", { class: "fill" }, "Done by ________ at ______"),
        ),
      ),
    ),
    h("p", {}, `Ordered by ${cfg.doctor.name}`),
    footer(ids.nursing),
  );
}

async function patientSheet(): Promise<HTMLElement> {
  const lang = param("lang") ?? patient.preferredLanguage;
  const r = await api<{ text: string }>("POST", "/ai/instructions", { visitId, language: lang });
  return h(
    "article",
    { class: "sheet a5 patient-sheet" },
    header(null, ids.rx),
    h("p", {}, h("strong", {}, patient.name), ` · Token ${visit.tokenNo} · ${languageName(lang)}`),
    h("p", { class: "patient-text", lang: lang.slice(0, 2) }, r.text),
    h(
      "div",
      { class: "sheet-bottom" },
      qr
        ? h(
            "figure",
            { class: "qr" },
            h("img", { src: qr, alt: "QR: listen again" }),
            h("figcaption", {}, "Scan to listen again"),
          )
        : h("span"),
      h("span"),
    ),
    footer(ids.rx),
  );
}

const sheet =
  doc === "lab"
    ? labSheet()
    : doc === "nursing"
      ? nursingSheet()
      : doc === "patient"
        ? await patientSheet()
        : rxSheet();
if (!data.locked) sheet.prepend(h("p", { class: "draft-stamp" }, "DRAFT — not confirmed by the doctor"));
replace($("#sheet"), sheet);
document.title = `${doc === "rx" ? ids.rx : doc === "lab" ? ids.lab : ids.nursing} · ${patient.name}`;
if (param("auto") === "1") setTimeout(() => window.print(), 400);
