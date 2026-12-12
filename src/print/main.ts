import "@fontsource-variable/inter";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";
import QRCode from "qrcode";
import { AI_TIMEOUT_MS, ApiErr, api } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { shareLink } from "../lib/share-link.ts";
import { $, h, param, replace } from "../lib/dom.ts";
import { fmtDate, fmtTime, joinItems, maskPhone, sexLabel } from "../lib/format.ts";
import type { AppConfig, LastVisit, Patient, Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";
import {
  amountText,
  durationLabel,
  formAbbrev,
  rxDisplayName,
  timingLabel,
} from "../../shared/clinical/readback.ts";
import { languageName } from "../../shared/i18n/languages.ts";

type Loaded = {
  visit: Visit;
  patient: Patient;
  lastVisit: LastVisit | null;
  note: ConsultationNote;
  locked: boolean;
};

const DOCS = ["rx", "lab", "nursing", "patient", "all"] as const;
type Doc = (typeof DOCS)[number];
type Sheet = Exclude<Doc, "all">;

const visitId = param("visit") ?? "";
const asked = param("doc") ?? "rx";
// An unknown doc prints the prescription, and the switch shows that (BUG-053).
const doc: Doc = (DOCS as readonly string[]).includes(asked) ? (asked as Doc) : "rx";
const [cfg, data] = await boot(() =>
  Promise.all([api<AppConfig>("GET", "/config"), api<Loaded>("GET", `/visits/${visitId}`)]),
);
const { visit, patient, note } = data;
const dateKey = visit.visitDate.replaceAll("-", "");
const ids = {
  rx: `RX-${dateKey}-${String(visit.tokenNo).padStart(3, "0")}`,
  lab: `LAB-${dateKey}-${String(visit.tokenNo).padStart(3, "0")}`,
  nursing: `NUR-${dateKey}-${String(visit.tokenNo).padStart(3, "0")}`,
};
const shareUrl = visit.shareCode ? shareLink(cfg, visit.shareCode) : null;
const qr = shareUrl ? await QRCode.toDataURL(shareUrl, { margin: 0, width: 200 }) : null;
const when = visit.confirmedAt
  ? `${fmtDate(visit.confirmedAt)} · ${fmtTime(visit.confirmedAt)}`
  : fmtDate(visit.visitDate);

const docs: [Sheet, string, boolean][] = [
  ["rx", "Prescription", true],
  ["lab", "Lab / scan slip", note.plan.investigations.length > 0],
  ["nursing", "Nursing orders", note.plan.nursing.length > 0],
  ["patient", "Patient sheet", data.locked], // made from the confirmed note only (BUG-076)
];
const available = docs.filter(([, , show]) => show);
/** "All" prints every sheet this visit has, one per page (BUG-053). */
const choices: [Doc, string][] = [
  ...available.map(([id, label]): [Doc, string] => [id, label]),
  ...(available.length > 1 ? [["all", "All"] as [Doc, string]] : []),
];
replace(
  $("#doc-switch"),
  choices.map(([id, label]) =>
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
      // A printout says plainly whether the doctor has confirmed it (BUG-055).
      data.locked
        ? h("p", { class: "verified-stamp" }, `Doctor-verified · ${when}`)
        : h("p", { class: "draft-stamp" }, `Draft — not confirmed · ${when}`),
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
            joinItems(
              note.diagnosis.map((d) =>
                d.kind === "rule_out"
                  ? `R/O ${d.text}`
                  : d.kind === "differential"
                    ? `DD ${d.text}`
                    : `${d.text}${d.kind === "provisional" ? " (provisional)" : ""}`,
              ),
            ),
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
              // A number stays with its unit: "2.5 mg", "1 tablet", "14 days" never break (BUG-176).
              h(
                "strong",
                {},
                `${formAbbrev(rx.form)} ${rxDisplayName(rx)}`.trim(),
                rx.strength ? [" ", h("span", { class: "keep" }, rx.strength)] : null,
              ),
              rx.brand ? h("span", { class: "brand" }, ` (${rx.brand})`) : null,
              rx.route && ["IM", "IV", "SC"].includes(rx.route) ? ` ${rx.route}` : null,
              rx.instructions ? h("div", { class: "instr" }, rx.instructions) : null,
            ),
            h("td", { class: "keep" }, rx.dose ?? "—"),
            h(
              "td",
              { class: "num keep" },
              rx.frequency === "SOS"
                ? "When needed"
                : rx.frequency === "STAT"
                  ? "Stat"
                  : (rx.pattern ?? rx.frequency ?? "—"),
            ),
            h("td", {}, timingLabel(rx.timing)),
            h("td", { class: "keep" }, durationLabel(rx)),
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
      ? h(
          "p",
          {},
          h("b", {}, "Advice: "),
          joinItems(
            note.plan.advice.map((x) => x.text),
            " · ",
          ),
        )
      : null,
    note.plan.followUp
      ? h(
          "p",
          {},
          h("b", {}, "Follow-up: "),
          note.plan.followUp.afterValue != null
            ? `after ${amountText(note.plan.followUp.afterValue, note.plan.followUp.afterUnit)}`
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
  let r: { text: string };
  try {
    r = await api<{ text: string }>(
      "POST",
      "/ai/instructions",
      { visitId, language: lang },
      { timeoutMs: AI_TIMEOUT_MS },
    );
  } catch (err) {
    // Not confirmed yet (409), or the server could not make them: say so, never a blank page (BUG-117).
    return h(
      "article",
      { class: "sheet a5 patient-sheet" },
      header(null, ids.rx),
      h(
        "p",
        { role: "alert" },
        err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not load the patient instructions.",
      ),
    );
  }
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

async function sheetFor(d: Sheet): Promise<HTMLElement> {
  const sheet =
    d === "lab"
      ? labSheet()
      : d === "nursing"
        ? nursingSheet()
        : d === "patient"
          ? await patientSheet()
          : rxSheet();
  if (!data.locked) sheet.prepend(h("p", { class: "draft-stamp" }, "DRAFT — not confirmed by the doctor"));
  return sheet;
}

replace($("#sheet"), await Promise.all((doc === "all" ? available.map(([id]) => id) : [doc]).map(sheetFor)));
// The title names the saved PDF, so each document gets its own (BUG-053).
const titles: Record<Doc, string> = {
  rx: ids.rx,
  lab: ids.lab,
  nursing: ids.nursing,
  patient: `${ids.rx} patient sheet`,
  all: `${ids.rx} all sheets`,
};
document.title = `${titles[doc]} · ${patient.name}`;
if (param("auto") === "1") setTimeout(() => window.print(), 400);
