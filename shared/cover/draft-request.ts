import type { CoverCard, CoverScheme, DraftLine, DraftRequest } from "../schemas/cover.ts";
import type { Side } from "../record/procedures.ts";
import { DESK } from "./pmjay-facts.ts";
import { dateText } from "./format.ts";

/**
 * The draft request she takes to the hospital's Arogya Mitra desk (CH-13.R4.4). It is in English, because the
 * desk reads it; the page around it is in her language. Every line says where it comes from (a source label, her
 * saved card, a dated fact), and a line with nothing behind it says so plainly ("Not found in the record"), so
 * nothing is filled in by guess. It never holds more than the last 4 characters of her card, nor her Aadhaar.
 */

export type DraftEvidence = { text: string; source: string };

export type DraftInput = {
  /** YYYY-MM-DD, the day it is prepared. */
  today: string;
  patient: { name: string; ageYears: number | null; sex: string | null };
  hospital: { name: string; desk: string | null; ownership: "private" | "public"; demo: boolean } | null;
  card: CoverCard | null;
  procedure: { name: string; side: Side | null; source: string };
  /** A government-hospital referral found in her record, quoted. */
  referral: DraftEvidence | null;
  /** The newest visit naming the procedure outside a referral. */
  doctorNote: DraftEvidence | null;
  xray: DraftEvidence | null;
  /** The package rate and the fact behind it. */
  pkg: DraftEvidence | null;
};

export const SCHEME_NAMES: Record<CoverScheme, string> = {
  pmjay: "Ayushman card (PM-JAY)",
  vay_vandana: "Ayushman Vay Vandana card (PM-JAY, 70+)",
  abark: "Arogya Karnataka card (AB-ArK)",
  none: "No card",
};

const SEX: Record<string, string> = { F: "female", M: "male", O: "other" };

/** "Saved in Dictora (demo card), confirmed by tap on 11 December 2026". */
export function cardSource(card: CoverCard): string {
  const how = card.confirmMethod === "voice" ? "confirmed by voice" : "confirmed by tap";
  return `Saved in Dictora${card.demo ? " (demo card)" : ""}, ${how} on ${dateText(card.confirmedAt, "en-IN")}`;
}

const missing = (label: string, text: string): DraftLine => ({ label, text, source: null });
const found = (label: string, e: DraftEvidence): DraftLine => ({ label, text: e.text, source: e.source });

export function draftRequest(input: DraftInput): DraftRequest {
  const { patient, hospital, card } = input;
  const who = [
    patient.name,
    patient.ageYears === null ? null : `${patient.ageYears} years`,
    patient.sex ? (SEX[patient.sex] ?? null) : null,
  ]
    .filter(Boolean)
    .join(", ");
  const desk = hospital?.desk ? `${hospital.desk}${hospital.demo ? " (demo)" : ""}` : "Arogya Mitra desk";
  const to = hospital ? `To: ${desk}, ${hospital.name}` : "To: the Arogya Mitra desk";
  const side = input.procedure.side
    ? ` (${input.procedure.side === "both" ? "both sides" : input.procedure.side})`
    : "";

  const lines: DraftLine[] = [
    { label: "Patient", text: who, source: "Dictora profile" },
    card && card.scheme !== "none"
      ? {
          label: "Card",
          text: `${SCHEME_NAMES[card.scheme]}${card.last4 ? `, ending ${card.last4}` : ""}${card.demo ? " (demo card)" : ""}`,
          source: cardSource(card),
        }
      : missing("Card", "Not saved in Dictora: please bring the card"),
    missing("Aadhaar", "Not kept by Dictora: please bring it"),
    { label: "Treatment", text: `${input.procedure.name}${side}`, source: input.procedure.source },
    input.referral
      ? found("Referral from a government hospital", input.referral)
      : missing("Referral from a government hospital", "Not found in the record"),
    input.doctorNote
      ? found("Doctor's note", input.doctorNote)
      : missing("Doctor's note", "Not found in the record"),
    input.xray ? found("X-ray report", input.xray) : missing("X-ray report", "Not found in the record"),
    input.pkg
      ? found("Package rate (AB-ArK)", input.pkg)
      : missing("Package rate (AB-ArK)", "Not known in Dictora"),
  ];
  const title = "Request for help with PM-JAY (AB-ArK) pre-authorisation";
  const request =
    "Please check whether this treatment can be cashless under PM-JAY (AB-ArK) at this hospital, and help with the referral and the pre-authorisation request.";
  const footer = `Draft prepared with Dictora on ${dateText(input.today, "en-IN")} from the patient's record. Indicative only; the scheme decides. SAST ${DESK.sast} · National helpline ${DESK.helpline}.`;
  const plain = [
    title,
    to,
    "",
    ...lines.map((l) => `${l.label}: ${l.text}${l.source ? `  [Source: ${l.source}]` : ""}`),
    "",
    request,
    "",
    footer,
  ].join("\n");
  return { title, to, lines, request, footer, plain };
}
