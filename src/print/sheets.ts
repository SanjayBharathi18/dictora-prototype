import { AI_TIMEOUT_MS, ApiErr, api } from "../lib/api.ts";
import { h, icon } from "../lib/dom.ts";
import { fmtDate, fmtTime, joinItems, maskPhone, sexLabel } from "../lib/format.ts";
import type { AppConfig, LastVisit, Patient, Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote, RxItem } from "../../shared/schemas/note.ts";
import {
  amountText,
  durationLabel,
  formAbbrev,
  rxDisplayName,
  timingLabel,
} from "../../shared/clinical/readback.ts";
import { languageName } from "../../shared/i18n/languages.ts";

export type Loaded = {
  visit: Visit;
  patient: Patient;
  lastVisit: LastVisit | null;
  note: ConsultationNote;
  locked: boolean;
};

export type Sheet = "rx" | "lab" | "nursing" | "patient";

const BANNER = "Doctor-verified record. AI-assisted transcription.";

/** A dose pattern such as 1-0-1: set in mono, like every value read back character by character. */
const PATTERN = /^[\d½¼¾.]+(-[\d½¼¾.]+){2,3}$/;

/** A line to fill in by hand: "Done by ________ at ______". */
const blank = (wide = false) =>
  h("span", { class: `blank ${wide ? "wide" : ""}`.trim(), "aria-hidden": "true" });

/**
 * The printed documents of one visit (docs/product.md): the A5 prescription, the lab and imaging requisition,
 * the nursing orders and the patient's instruction sheet. Black on white only. Every sheet has the same header
 * (clinic, doctor, document id, the doctor-verified or draft stamp, the token) and the same footer with the banner.
 */
export function createSheets(cfg: AppConfig, data: Loaded, qr: string | null) {
  const { visit, patient, note } = data;
  const day = visit.visitDate.replaceAll("-", "");
  const token = String(visit.tokenNo).padStart(3, "0");
  const ids = { rx: `RX-${day}-${token}`, lab: `LAB-${day}-${token}`, nursing: `NUR-${day}-${token}` };
  const when = visit.confirmedAt
    ? `${fmtDate(visit.confirmedAt)}, ${fmtTime(visit.confirmedAt)}`
    : fmtDate(visit.visitDate);

  // A printout says plainly whether the doctor has confirmed it.
  const stamp = () =>
    data.locked
      ? h(
          "p",
          { class: "verified-stamp" },
          icon("checkCircle"),
          h("span", {}, h("b", {}, "Doctor-verified"), h("span", {}, when)),
        )
      : h(
          "p",
          { class: "draft-stamp" },
          h("span", {}, h("b", {}, "Draft, not confirmed"), h("span", {}, when)),
        );

  function header(title: string | null, id: string): HTMLElement {
    return h(
      "header",
      { class: "doc-head" },
      h(
        "div",
        { class: "doc-clinic" },
        h("p", { class: "clinic" }, cfg.clinic.name.toUpperCase()),
        h(
          "p",
          { class: "clinic-line" },
          [cfg.clinic.department, cfg.clinic.address, cfg.clinic.phone].join(", "),
        ),
        h(
          "p",
          { class: "doctor" },
          `${cfg.doctor.name}, ${cfg.doctor.qualification}`,
          h("span", { class: "reg" }, `Reg. ${cfg.doctor.regNo}`),
        ),
      ),
      h(
        "div",
        { class: "doc-meta" },
        title ? h("p", { class: "doc-title" }, title) : null,
        h("p", { class: "doc-id mono" }, id),
        stamp(),
        h("p", { class: "token-print" }, "Token", h("b", { class: "mono" }, visit.tokenNo)),
      ),
    );
  }

  function patientBlock(): HTMLElement {
    return h(
      "section",
      { class: "pt", "aria-label": "Patient" },
      h(
        "p",
        { class: "pt-name" },
        h("strong", {}, patient.name),
        h("span", {}, `${patient.ageYears ?? "—"} y, ${sexLabel(patient.sex)}`),
      ),
      h(
        "p",
        { class: "pt-ids" },
        h("span", {}, "MRN ", h("span", { class: "mono" }, patient.mrn)),
        h("span", {}, `Phone ${maskPhone(patient.phone)}`),
        h("span", {}, `ABHA ${patient.abhaNumber ?? "not recorded"}`),
      ),
      h(
        "p",
        { class: "pt-allergy" },
        h("b", {}, "Allergies: "),
        patient.allergies.length ? h("b", {}, patient.allergies.join(", ").toUpperCase()) : "None recorded",
      ),
    );
  }

  function footer(id: string): HTMLElement {
    return h(
      "footer",
      { class: "doc-foot" },
      h("p", {}, icon("shield"), BANNER),
      h("p", {}, "Dictora ", h("span", { class: "mono" }, id)),
    );
  }

  function signature(): HTMLElement {
    return h(
      "div",
      { class: "sign" },
      h("div", { class: "sign-line" }),
      h("p", {}, cfg.doctor.name),
      h("p", { class: "sign-label" }, "Signature"),
    );
  }

  function qrFigure(caption: string, alt: string): HTMLElement {
    return qr
      ? h("figure", { class: "qr" }, h("img", { src: qr, alt }), h("figcaption", {}, caption))
      : h("span");
  }

  /** Label and value rows: C/O, O/E, Dx on the prescription; tests, advice, follow-up and referral under it. */
  function rows(cls: string, items: [string, string | null][]): HTMLElement | null {
    const shown = items.filter((x): x is [string, string] => Boolean(x[1]));
    return shown.length
      ? h(
          "dl",
          { class: cls },
          shown.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]),
        )
      : null;
  }

  function sheet(cls: string, ...children: (HTMLElement | null)[]): HTMLElement {
    const el = h("article", { class: `sheet a5 ${cls}`.trim() }, ...children);
    if (!data.locked) el.prepend(h("p", { class: "draft-box" }, "Draft, not confirmed by the doctor"));
    return el;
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

  const oe = [vitals.join(", "), note.findings.exam.map((e) => e.finding).join("; ")]
    .filter(Boolean)
    .join("; ");
  const dx = joinItems(
    note.diagnosis.map((d) =>
      d.kind === "rule_out"
        ? `R/O ${d.text}`
        : d.kind === "differential"
          ? `DD ${d.text}`
          : `${d.text}${d.kind === "provisional" ? " (provisional)" : ""}`,
    ),
  );
  const fu = note.plan.followUp;
  const followUp = fu
    ? [
        fu.afterValue != null ? `after ${amountText(fu.afterValue, fu.afterUnit)}` : "",
        fu.condition ? fu.condition.toLowerCase() : "",
      ]
        .filter(Boolean)
        .join("; ")
    : null;
  const ref = note.plan.referral;

  function rxRow(rx: RxItem, i: number): HTMLElement {
    const often =
      rx.frequency === "SOS"
        ? "When needed"
        : rx.frequency === "STAT"
          ? "Stat"
          : (rx.pattern ?? rx.frequency ?? "—");
    return h(
      "tr",
      {},
      h("td", { class: "n" }, i + 1),
      h(
        "td",
        { class: "med" },
        // A number stays with its unit: "2.5 mg", "1 tablet", "14 days" never break.
        h(
          "strong",
          {},
          `${formAbbrev(rx.form)} ${rxDisplayName(rx)}`.trim(),
          rx.strength ? [" ", h("span", { class: "keep" }, rx.strength)] : null,
        ),
        rx.brand ? h("span", { class: "brand" }, ` (${rx.brand})`) : null,
        rx.route && ["IM", "IV", "SC"].includes(rx.route) ? ` ${rx.route}` : null,
        rx.instructions ? h("span", { class: "instr" }, rx.instructions) : null,
      ),
      h("td", { class: "keep" }, rx.dose ?? "—"),
      h("td", { class: `keep ${PATTERN.test(often) ? "mono" : ""}`.trim() }, often),
      h("td", { class: "keep" }, timingLabel(rx.timing)),
      h("td", { class: "keep" }, durationLabel(rx)),
    );
  }

  function table(head: string[], body: HTMLElement[], cls: string): HTMLElement {
    return h(
      "table",
      { class: `print-rx ${cls}` },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          head.map((t) => h("th", { scope: "col" }, t)),
        ),
      ),
      h("tbody", {}, body),
    );
  }

  function rx(): HTMLElement {
    return sheet(
      "",
      header(null, ids.rx),
      patientBlock(),
      rows("clin", [
        ["C/O", note.chiefComplaint || null],
        ["O/E", oe || null],
        ["Dx", dx || null],
      ]),
      h(
        "div",
        { class: "rx-head" },
        h("p", { class: "rx-symbol", "aria-label": "Prescription" }, "℞"),
        note.plan.rx.some((x) => PATTERN.test(x.pattern ?? ""))
          ? h("p", { class: "legend" }, "When: 1-0-1 = morning, afternoon, night")
          : null,
      ),
      table(
        ["#", "Medicine", "Dose", "When", "Food", "Duration"],
        note.plan.rx.length
          ? note.plan.rx.map(rxRow)
          : [
              h(
                "tr",
                {},
                h(
                  "td",
                  { class: "none", colspan: 6 },
                  data.locked ? "No medicines prescribed." : "No medicines in the note yet.",
                ),
              ),
            ],
        "rx-table",
      ),
      rows("plan", [
        [
          "Tests",
          note.plan.investigations.length
            ? `${note.plan.investigations.map((x) => x.name).join(", ")} (see lab slip)`
            : null,
        ],
        [
          "Advice",
          joinItems(
            note.plan.advice.map((x) => x.text),
            "; ",
          ) || null,
        ],
        ["Follow-up", followUp],
        ["Referral", ref ? `${ref.to}${ref.reason ? `: ${ref.reason}` : ""}` : null],
      ]),
      h(
        "div",
        { class: "sheet-bottom" },
        qrFigure("Scan to hear instructions", "QR: take-home instructions"),
        signature(),
      ),
      footer(ids.rx),
    );
  }

  function lab(): HTMLElement {
    const category = (c: string) =>
      c === "imaging" ? "Imaging" : c === "cardiac" ? "Cardiac" : c === "lab" ? "Lab" : "Other";
    return sheet(
      "",
      header("LAB / IMAGING REQUISITION", ids.lab),
      patientBlock(),
      rows("clin wide", [
        [
          "Clinical note",
          [
            note.chiefComplaint,
            note.diagnosis.length ? `Dx: ${note.diagnosis.map((d) => d.text).join("; ")}` : null,
          ]
            .filter(Boolean)
            .join(". ") || "—",
        ],
      ]),
      table(
        ["#", "Test", "Type", "Urgency", "Notes"],
        note.plan.investigations.map((x, i) =>
          h(
            "tr",
            {},
            h("td", { class: "n" }, i + 1),
            h("td", {}, h("strong", {}, x.name)),
            h("td", {}, category(x.category)),
            h("td", {}, x.urgency === "urgent" ? h("b", {}, "URGENT") : "Routine"),
            h("td", {}, x.specifics ?? ""),
          ),
        ),
        "lab-table",
      ),
      h("p", { class: "fill" }, "Sample collected by", blank(true), "Time", blank()),
      h("div", { class: "sheet-bottom" }, h("span"), signature()),
      footer(ids.lab),
    );
  }

  function nursing(): HTMLElement {
    return sheet(
      "",
      header("NURSING ORDERS", ids.nursing),
      patientBlock(),
      h(
        "ol",
        { class: "nursing-list" },
        note.plan.nursing.map((n) =>
          h(
            "li",
            {},
            h("strong", {}, n.details),
            h("p", { class: "fill" }, "Done by", blank(true), "at", blank()),
          ),
        ),
      ),
      h("p", { class: "ordered" }, `Ordered by ${cfg.doctor.name}`),
      footer(ids.nursing),
    );
  }

  /** Her instructions in her language (or `lang`), made from the confirmed note only. */
  async function patientSheet(lang: string): Promise<HTMLElement> {
    let text: string;
    try {
      text = (
        await api<{ text: string }>(
          "POST",
          "/ai/instructions",
          { visitId: visit.id, language: lang },
          { timeoutMs: AI_TIMEOUT_MS },
        )
      ).text;
    } catch (err) {
      // Not confirmed yet (409), or the server could not make them: say so, never a blank page.
      return sheet(
        "patient-sheet",
        header(null, ids.rx),
        h(
          "p",
          { class: "sheet-message", role: "alert" },
          err instanceof ApiErr ? `${err.message} ${err.hint}` : "Could not load the patient instructions.",
        ),
        footer(ids.rx),
      );
    }
    return sheet(
      "patient-sheet",
      header(null, ids.rx),
      h("p", { class: "pt-name" }, h("strong", {}, patient.name), h("span", {}, languageName(lang))),
      h("p", { class: "patient-text", lang: lang.slice(0, 2) }, text),
      h("div", { class: "sheet-bottom" }, qrFigure("Scan to listen again", "QR: listen again"), h("span")),
      footer(ids.rx),
    );
  }

  return { ids, rx, lab, nursing, patient: patientSheet };
}
