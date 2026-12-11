import { MEENAKSHI_PATIENT, MEENAKSHI_VISITS } from "../demo/meenakshi.ts";
import {
  extractLine,
  type DocType,
  type ExtractLine,
  type RecordExtract,
} from "../schemas/record-extract.ts";
import type { DemoDocKey } from "../schemas/sources.ts";
import { shiftDate } from "./sources.ts";

/**
 * The demo documents (CH-11, P4.8): fictional papers that come pre-read, labelled demo (C9). Each has
 * its printed text, the `RecordExtract` an AI read would give (every line copied from the paper, with its
 * page), and a text-on-paper SVG rendering. Nothing here resembles a scan.
 *
 *   xray-knees        her X-ray report, 3 days after the September visit that ordered it (seeded)
 *   old-prescription  a 2025 prescription with diclofenac 50 mg BD (seeded; also in the picker)
 *   cbc-report        a normal blood count (picker only)
 *   abha-cataract     a 2019 discharge summary, cataract surgery, right eye (ABHA demo)
 *   abha-renal        a 2024 renal function report, creatinine 0.9 mg/dL (ABHA demo)
 */

export type DemoDoc = {
  key: DemoDocKey;
  /** `upload`: one of her papers, pre-read. `abha`: imported through ABHA (demo) from another hospital. */
  kind: "upload" | "abha";
  docType: DocType;
  title: string;
  facility: string;
  /** Printed under the facility's name. */
  address: string;
  author: string;
  /** A fixed date, or a number of days before the day the seed runs. */
  date: string | { daysAgo: number };
  /** The heading printed on the paper. */
  heading: string;
  /** The paper's text, top to bottom (one page). A line in capitals is printed as a heading. */
  body: readonly string[];
  /** What was read: each line's text is printed in `body` exactly. */
  lines: readonly ExtractLine[];
};

/** The September visit ordered the knee X-ray; the report is dated 3 days after it. */
const SEP_VISIT_DAYS_AGO = MEENAKSHI_VISITS.find((v) => v.id === "v-meenakshi-2")?.daysAgo ?? 90;

const XRAY = "X-ray knees";

const lab = (id: string, test: string, value: string, unit: string, refRange: string, text: string) =>
  extractLine({ id, kind: "lab_value", text, test, value, unit, refRange, flag: "normal" });

export const DEMO_DOCS: Readonly<Record<DemoDocKey, DemoDoc>> = {
  "xray-knees": {
    key: "xray-knees",
    kind: "upload",
    docType: "imaging_report",
    title: "X-ray report, both knees",
    facility: "Tulasi Imaging Centre",
    address: "11th Main Road, Jayanagar, Bengaluru",
    author: "Dr Priya Iyer, MD (Radiodiagnosis)",
    date: { daysAgo: SEP_VISIT_DAYS_AGO - 3 },
    heading: "RADIOLOGY REPORT",
    body: [
      "Study: X-ray both knees, standing AP and lateral views",
      "Referred by: Dr Ananya Rao, City District Hospital",
      "FINDINGS",
      "Right knee: marked narrowing of the medial, lateral and patellofemoral joint spaces, with large osteophytes and subchondral sclerosis. Varus alignment.",
      "Left knee: moderate narrowing of the medial joint space with osteophytes. Lateral and patellofemoral compartments relatively preserved.",
      "No fracture or dislocation. Soft tissues unremarkable.",
      "IMPRESSION",
      "1. Severe tricompartmental osteoarthritis, right knee (Kellgren-Lawrence grade IV).",
      "2. Moderate osteoarthritis, left knee (KL grade II-III).",
    ],
    lines: [
      extractLine({
        id: "l1",
        kind: "impression",
        text: "Severe tricompartmental osteoarthritis, right knee (Kellgren-Lawrence grade IV)",
        test: XRAY,
        side: "right",
        flag: "abnormal",
      }),
      extractLine({
        id: "l2",
        kind: "impression",
        text: "Moderate osteoarthritis, left knee (KL grade II-III)",
        test: XRAY,
        side: "left",
        flag: "abnormal",
      }),
      extractLine({
        id: "l3",
        kind: "finding",
        text: "Right knee: marked narrowing of the medial, lateral and patellofemoral joint spaces, with large osteophytes and subchondral sclerosis. Varus alignment.",
        test: XRAY,
        side: "right",
      }),
      extractLine({
        id: "l4",
        kind: "finding",
        text: "Left knee: moderate narrowing of the medial joint space with osteophytes. Lateral and patellofemoral compartments relatively preserved.",
        test: XRAY,
        side: "left",
      }),
      extractLine({
        id: "l5",
        kind: "finding",
        text: "No fracture or dislocation. Soft tissues unremarkable.",
        test: XRAY,
        side: "both",
      }),
    ],
  },
  "old-prescription": {
    key: "old-prescription",
    kind: "upload",
    docType: "prescription",
    title: "Prescription, Sri Lakshmi Clinic",
    facility: "Sri Lakshmi Clinic",
    address: "Gandhi Bazaar, Basavanagudi, Bengaluru",
    author: "Dr S. Raghavan, MBBS",
    date: "2025-06-14",
    heading: "PRESCRIPTION",
    body: [
      "C/o: pain in both knees, 3 weeks",
      "RX",
      "1. Tab. Diclofenac 50 mg, 1 tablet twice a day (BD) after food, for 10 days",
      "Advice: hot fomentation to both knees",
      "Review if the pain continues.",
    ],
    lines: [
      extractLine({ id: "l1", kind: "other", text: "C/o: pain in both knees, 3 weeks", side: "both" }),
      extractLine({
        id: "l2",
        kind: "medicine",
        text: "Tab. Diclofenac 50 mg, 1 tablet twice a day (BD) after food, for 10 days",
        medicine: {
          name: "Diclofenac",
          strength: "50 mg",
          dose: "1 tablet",
          frequency: "BD",
          duration: "10 days",
        },
      }),
      extractLine({ id: "l3", kind: "advice", text: "Advice: hot fomentation to both knees" }),
      extractLine({ id: "l4", kind: "follow_up", text: "Review if the pain continues." }),
    ],
  },
  "cbc-report": {
    key: "cbc-report",
    kind: "upload",
    docType: "lab_report",
    title: "Complete blood count",
    facility: "Lotus Path Lab",
    address: "4th Block, Jayanagar, Bengaluru",
    author: "Dr N. Shalini, MD (Pathology)",
    date: "2026-11-28",
    heading: "LABORATORY REPORT",
    body: [
      "Test: Complete blood count (CBC)",
      "Haemoglobin: 12.4 g/dL (12.0 - 15.0)",
      "Total WBC count: 7,400 /cumm (4,000 - 11,000)",
      "Platelet count: 2.6 lakh/cumm (1.5 - 4.5)",
      "ESR: 18 mm/hr (0 - 20)",
    ],
    lines: [
      lab("l1", "Haemoglobin", "12.4", "g/dL", "12.0 - 15.0", "Haemoglobin: 12.4 g/dL (12.0 - 15.0)"),
      lab(
        "l2",
        "Total WBC count",
        "7,400",
        "/cumm",
        "4,000 - 11,000",
        "Total WBC count: 7,400 /cumm (4,000 - 11,000)",
      ),
      lab(
        "l3",
        "Platelet count",
        "2.6",
        "lakh/cumm",
        "1.5 - 4.5",
        "Platelet count: 2.6 lakh/cumm (1.5 - 4.5)",
      ),
      lab("l4", "ESR", "18", "mm/hr", "0 - 20", "ESR: 18 mm/hr (0 - 20)"),
    ],
  },
  "abha-cataract": {
    key: "abha-cataract",
    kind: "abha",
    docType: "discharge_summary",
    title: "Discharge summary: cataract surgery, right eye",
    facility: "Thamarai Eye Hospital, Chennai",
    address: "Anna Nagar, Chennai",
    author: "Dr R. Venkatesan, MS (Ophthalmology)",
    date: "2019-03-15",
    heading: "DISCHARGE SUMMARY",
    body: [
      "Admitted: 14 Mar 2019 · Discharged: 15 Mar 2019",
      "Diagnosis: Age-related cataract, right eye",
      "Procedure: Phacoemulsification with foldable IOL implantation, right eye, on 14 Mar 2019",
      "Anaesthesia: topical",
      "Condition at discharge: stable, right eye quiet",
    ],
    lines: [
      extractLine({
        id: "l1",
        kind: "diagnosis",
        text: "Diagnosis: Age-related cataract, right eye",
        side: "right",
      }),
      extractLine({
        id: "l2",
        kind: "procedure",
        text: "Procedure: Phacoemulsification with foldable IOL implantation, right eye, on 14 Mar 2019",
        side: "right",
      }),
      extractLine({
        id: "l3",
        kind: "other",
        text: "Condition at discharge: stable, right eye quiet",
        side: "right",
      }),
    ],
  },
  "abha-renal": {
    key: "abha-renal",
    kind: "abha",
    docType: "lab_report",
    title: "Renal function test",
    facility: "Sangam Clinical Laboratory, Chennai",
    address: "T. Nagar, Chennai",
    author: "Dr A. Selvi, MD (Biochemistry)",
    date: "2024-07-02",
    heading: "RENAL FUNCTION TEST",
    body: [
      "Serum creatinine: 0.9 mg/dL (0.6 - 1.1)",
      "Blood urea: 28 mg/dL (15 - 40)",
      "Serum sodium: 138 mmol/L (135 - 145)",
      "Serum potassium: 4.2 mmol/L (3.5 - 5.1)",
    ],
    lines: [
      lab("l1", "Serum creatinine", "0.9", "mg/dL", "0.6 - 1.1", "Serum creatinine: 0.9 mg/dL (0.6 - 1.1)"),
      lab("l2", "Blood urea", "28", "mg/dL", "15 - 40", "Blood urea: 28 mg/dL (15 - 40)"),
      lab("l3", "Serum sodium", "138", "mmol/L", "135 - 145", "Serum sodium: 138 mmol/L (135 - 145)"),
      lab("l4", "Serum potassium", "4.2", "mmol/L", "3.5 - 5.1", "Serum potassium: 4.2 mmol/L (3.5 - 5.1)"),
    ],
  },
};

/** "Try a demo file": what the picker offers. */
export const DEMO_PICKER: readonly DemoDocKey[] = ["old-prescription", "cbc-report"];

/** What linking ABHA (demo) imports, in this order. */
export const ABHA_DOCS: readonly DemoDocKey[] = ["abha-cataract", "abha-renal"];

/** Meenakshi's seeded papers, with fixed ids so later changes can name them. */
export const MEENAKSHI_DEMO_ITEMS: readonly { id: string; key: DemoDocKey }[] = [
  { id: "ri-m-xray", key: "xray-knees" },
  { id: "ri-m-old-rx", key: "old-prescription" },
];

/** The ABHA (demo) record of one document for one patient: a fixed id, so importing twice adds nothing. */
export function abhaItemId(key: DemoDocKey, patientId: string): string {
  return `${key}-${patientId}`;
}

/** The date printed on the document (YYYY-MM-DD), for a seed that runs on `today`. */
export function demoDate(doc: DemoDoc, today: string): string {
  return typeof doc.date === "string" ? doc.date : shiftDate(today, -doc.date.daysAgo);
}

/** What the AI would have read from the document. */
export function demoExtract(doc: DemoDoc, today: string): RecordExtract {
  return {
    docType: doc.docType,
    title: doc.title,
    date: demoDate(doc, today),
    facility: doc.facility,
    author: doc.author,
    lines: doc.lines.map((l) => ({ ...l })),
  };
}

// ------------------------------------------------------------------ rendering

/** The day the committed renderings in `src/public/demo-docs/<key>.svg` show: the finale. */
export const SAMPLE_DAY = "2026-12-13";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09-17" → "17 Sep 2026". */
export function paperDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : date;
}

/** "Meenakshi Sundaram, 72 F" (the age on the paper's date when the age now is known). */
export function patientLine(
  p: { name: string; ageYears: number | null; sex: string | null },
  paper: string,
  today: string,
): string {
  const age =
    p.ageYears == null ? null : p.ageYears - (Number(today.slice(0, 4)) - Number(paper.slice(0, 4)));
  return [p.name, [age != null && age >= 0 ? String(age) : "", p.sex ?? ""].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
  );

/** Breaks a line into rows of at most `width` characters, at spaces. */
export function wrap(text: string, width: number): string[] {
  const rows: string[] = [];
  let row = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (row && row.length + 1 + word.length > width) {
      rows.push(row);
      row = word;
    } else row = row ? `${row} ${word}` : word;
  }
  if (row) rows.push(row);
  return rows.length ? rows : [""];
}

const isHeading = (line: string) => /^[A-Z][A-Z ]{1,30}$/.test(line);

/**
 * The document as a small text-on-paper SVG: the facility, a "DEMO · fictional" mark, the heading, the
 * patient and date, the body as printed and a footer that says it is not a real report (C9).
 */
export function demoDocSvg(doc: DemoDoc, o: { date: string; patient: string }): string {
  const W = 760;
  const X = 40;
  const parts: string[] = [];
  let y = 56;
  const text = (s: string, size: number, extra = "") =>
    parts.push(`<text x="${X}" y="${y}" font-size="${size}"${extra}>${esc(s)}</text>`);
  text(doc.facility, 24, ' font-weight="bold"');
  parts.push(
    `<text x="${W - X}" y="40" font-size="14" font-weight="bold" fill="firebrick" text-anchor="end">DEMO · fictional</text>`,
  );
  y += 24;
  text(`${doc.address} (fictional)`, 14, ' fill="dimgray"');
  y += 34;
  text(doc.heading, 18, ' font-weight="bold" letter-spacing="2"');
  y += 14;
  parts.push(`<line x1="${X}" y1="${y}" x2="${W - X}" y2="${y}" stroke="dimgray" stroke-width="1"/>`);
  y += 30;
  text(`Patient: ${o.patient}`, 15);
  y += 22;
  text(`Date: ${paperDate(o.date)}`, 15);
  y += 16;
  for (const line of doc.body) {
    if (isHeading(line)) {
      y += 32;
      text(line, 15, ' font-weight="bold"');
      continue;
    }
    y += 10;
    for (const row of wrap(line, 84)) {
      y += 22;
      text(row, 15);
    }
  }
  y += 46;
  text(doc.author, 15, ' font-style="italic"');
  y += 36;
  text("Fictional document made for the Dictora demo. Not a real report.", 12, ' fill="firebrick"');
  const H = y + 30;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif" fill="black">`,
    `<title>${esc(`${doc.title} (demo)`)}</title>`,
    `<rect width="${W}" height="${H}" fill="white" stroke="lightgray"/>`,
    ...parts,
    "</svg>",
    "",
  ].join("\n");
}

/**
 * The committed sample rendering of a document (`src/public/demo-docs/<key>.svg`): Meenakshi's paper as
 * it would be seeded on `SAMPLE_DAY`. A test checks the files still match.
 */
export function sampleRendering(key: DemoDocKey): string {
  const doc = DEMO_DOCS[key];
  const date = demoDate(doc, SAMPLE_DAY);
  return demoDocSvg(doc, { date, patient: patientLine(MEENAKSHI_PATIENT, date, SAMPLE_DAY) });
}
