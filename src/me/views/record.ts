import { h, icon, replace, type IconName } from "../../lib/dom.ts";
import { LABEL_CHIP, LABEL_ICON } from "../../lib/label-chip.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type { RecordResponse, SourceLabel, TimelineEntry } from "../../../shared/schemas/platform.ts";
import type { ViewCtx } from "../ctx.ts";
import { whenTile } from "../app.ts";
import { routeHref } from "../router.ts";

/** What sits under Reports: what she brought (uploads) and what came from ABHA. The rest are visits. */
const REPORT_KINDS = new Set(["upload", "abha"]);

/** Labels whose later parts (who, where, when) the screen already shows; any other label shows in full. */
const SHORTENS = new Set<string>(["doctor_confirmed", "abha_demo"]);

/** The colour a source label's line takes: green only for a doctor's confirmation, violet for AI. */
const SRC_TONE: Record<string, string> = { verified: "ok", ai: "ai", warn: "warn", info: "" };

/** A title from the server, its parts joined with commas rather than dots. */
const commas = (words: string) => words.replaceAll(" · ", ", ");

/** A visit opens its own screen; an item opens as one item of Add a report (`#/upload?item=`). */
const hrefOf = (e: TimelineEntry) =>
  e.type === "visit" ? routeHref("visit", { id: e.id }) : routeHref("upload", { item: e.id });

/**
 * Where an entry came from, always in view. Short: a doctor's confirmation or an ABHA record shows its first
 * words only, where the screen already names who, where and when. Anything else shows in full, so "not checked by
 * a doctor" is never cut. `where` (a visit's hospital) joins the line, so a visit card ends with one small line.
 */
export function sourceLine(label: SourceLabel, short = false, where: string | null = null): HTMLElement {
  const text = short && SHORTENS.has(label.key) ? (label.text.split(" · ")[0] ?? label.text) : label.text;
  const words = text.replaceAll(" · ", ", ");
  return h(
    "span",
    { class: `src ${SRC_TONE[LABEL_CHIP[label.key]] ?? ""}`.trim() },
    icon(LABEL_ICON[label.key], { fill: label.key === "doctor_confirmed" }),
    h("span", {}, where ? `${words}, ${where}` : words),
  );
}

/** The report icons: an X-ray or scan, a lab test, a prescription; null for anything else. */
export function reportIcon(title: string): IconName | null {
  if (/x-?ray|\bscan\b|\bmri\b|\bct\b|ultrasound|sonograph|imaging/i.test(title)) return "xray";
  if (/blood|\blab\b|\btest\b|\bcount\b|creatinine|sugar|hba1c|lipid|urine|renal|thyroid|panel/i.test(title))
    return "flask";
  if (/prescription|\brx\b/i.test(title)) return "pill";
  return null;
}

/**
 * `#/record`: her reports, then her visits at every hospital, newest first,
 * each a card that opens it and says where it came from. Adding a report sits at the end of Reports; Visits shows
 * once there is one. Hiding an entry from doctors is on the entry's own screen (only she may).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, patient, lang } = ctx;
  const pid = encodeURIComponent(patient.patientId);
  const { entries } = await ctx.api<RecordResponse>(
    "GET",
    `/me/patients/${pid}/record?lang=${encodeURIComponent(lang)}`,
  );
  const reports = entries.filter((e) => e.type === "item" && REPORT_KINDS.has(e.kind ?? ""));
  const visits = entries.filter((e) => !reports.includes(e));

  const hidden = (e: TimelineEntry) =>
    e.hidden ? h("span", { class: "src warn" }, icon("eyeOff"), h("span", {}, t("me.record.hidden"))) : null;

  // The report's icon, its name, then one line with its date and what it found.
  const reportRow = (e: TimelineEntry) =>
    h(
      "a",
      { class: "visit-card me-report", href: hrefOf(e), "data-id": e.id },
      icon(reportIcon(e.title) ?? LABEL_ICON[e.label.key]),
      h(
        "span",
        { class: "vc" },
        h("b", { class: "me-line" }, commas(e.title) || t("me.record.open")),
        h(
          "span",
          { class: "dx me-line" },
          [e.date ? labelDate(e.date, lang) : t("me.record.undated"), e.summary.split("\n")[0]]
            .filter(Boolean)
            .join(", "),
        ),
        sourceLine(e.label, true),
        hidden(e),
      ),
    );

  const visitCard = (e: TimelineEntry) =>
    h(
      "a",
      { class: "card visit-card", href: hrefOf(e), "data-id": e.id, "data-grow": "" },
      e.date ? whenTile(e.date, lang) : h("span", { class: "when" }, icon("calendar")),
      h(
        "span",
        { class: "vc" },
        h("b", {}, e.doctor ?? e.hospital ?? commas(e.title)),
        e.date ? h("span", { class: "visually-hidden" }, labelDate(e.date, lang)) : null,
        e.title ? h("span", { class: "dx me-clamp" }, commas(e.title)) : null,
        sourceLine(e.label, true, e.doctor ? e.hospital : null),
        hidden(e),
      ),
    );

  replace(
    ctx.el,
    h(
      "h1",
      {},
      patient.role === "self" ? t("me.tile.record") : t("me.record.titleOf", { name: patient.firstName }),
    ),
    h(
      "section",
      { "aria-labelledby": "me-reports-h" },
      h("div", { class: "sec-h" }, h("h2", { id: "me-reports-h" }, t("me.record.reports"))),
      h(
        "div",
        { class: "card me-group" },
        reports.map(reportRow),
        // The section's one thing to do: add a report.
        h(
          "a",
          { class: "me-add", href: routeHref("upload") },
          h("span", { class: "ri" }, icon("plus")),
          h("span", {}, t("me.tile.upload")),
        ),
      ),
    ),
    visits.length
      ? h(
          "section",
          { "aria-labelledby": "me-visits-h" },
          h("div", { class: "sec-h" }, h("h2", { id: "me-visits-h" }, t("me.record.visits"))),
          h("div", { class: "me-list" }, visits.map(visitCard)),
        )
      : null,
    entries.length ? null : h("p", { class: "me-note me-record-empty" }, t("me.record.empty")),
  );
}
