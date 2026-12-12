import { h, icon } from "../lib/dom.ts";
import { labelDate } from "../../shared/record/provenance.ts";
import type {
  Brief,
  BriefLine,
  BriefProcedure,
  BriefSource,
  LineMode,
  OpenLoop,
} from "../../shared/schemas/record.ts";
import { labelChip, type OpenSource } from "./source.ts";

/** "Rules mode" or "AI-found" beside a line found by the rules regex or the LLM (C7, C9); nothing for a note field. */
function modeChip(mode: LineMode): HTMLElement | null {
  if (mode === "rules")
    return h(
      "span",
      { class: "badge rules", title: "Found by rules over the doctor's own words (no AI)" },
      "Rules mode",
    );
  if (mode === "live")
    return h(
      "span",
      { class: "badge live", title: "Found by AI; its quote was checked against the doctor's words" },
      "AI-found, quote checked",
    );
  return null;
}

const LOOP_WORDS: Record<OpenLoop["kind"], string> = {
  test: "Test pending",
  referral: "Referral open",
  follow_up: "Follow-up",
  stopped: "Stopped",
  watch: "Watch for",
};

/**
 * The next-doctor brief (R3, R4): problems, medicines, allergies, key results, open loops, since her last
 * visit and the planned procedure, on one screen. Every line names its source and opens it (C19).
 */
export function briefView(brief: Brief, open: OpenSource): HTMLElement {
  const sourceButton = (s: BriefSource, text = "Source") =>
    h(
      "button",
      {
        class: "btn ghost",
        type: "button",
        title: `${s.label}${s.quote ? `: "${s.quote}"` : ""}`,
        onclick: () => void open(s),
      },
      icon("file"),
      text,
    );

  const line = (l: BriefLine, lead?: string) =>
    h(
      "li",
      { class: "stack", "data-id": l.id },
      h(
        "div",
        { class: "row between" },
        h(
          "span",
          {},
          lead ? h("span", { class: "chip info" }, lead) : null,
          lead ? " " : null,
          h("strong", {}, l.text),
        ),
        h("span", { class: "row" }, modeChip(l.mode), sourceButton(l)),
      ),
      l.detail ? h("p", { class: "small" }, l.detail) : null,
      h("p", { class: "row" }, labelChip(l.sourceKey, l.label)),
      l.also.length
        ? h(
            "details",
            {},
            h(
              "summary",
              { class: "small" },
              `Also in ${l.also.length} more source${l.also.length === 1 ? "" : "s"}`,
            ),
            h(
              "div",
              { class: "stack" },
              l.also.map((a) =>
                h("p", { class: "row" }, labelChip(a.sourceKey, a.label), sourceButton(a, "Open")),
              ),
            ),
          )
        : null,
    );

  const section = (title: string, ic: Parameters<typeof icon>[0], items: HTMLElement[], empty: string) =>
    h(
      "section",
      { class: "card stack" },
      h("h2", {}, icon(ic), ` ${title}`),
      items.length ? h("ul", { class: "me-lines" }, items) : h("p", { class: "muted" }, empty),
    );

  const loopLead = (l: OpenLoop) =>
    l.kind === "follow_up" && l.due ? `${LOOP_WORDS.follow_up} due ${labelDate(l.due)}` : LOOP_WORDS[l.kind];

  const since = brief.since;
  const sinceBody = since
    ? [
        h(
          "p",
          {},
          `Since ${labelDate(since.since)}`,
          since.atViewerHospital ? " (her last visit at your hospital)" : " (her last visit)",
          since.from ? [" · ", sourceButton(since.from)] : null,
        ),
        h(
          "p",
          {},
          `Doses she checked in: ${since.doses.taken} taken, ${since.doses.notTaken} not taken, ${since.doses.unsure} unsure.`,
        ),
        since.feelings.length
          ? h(
              "ul",
              {},
              since.feelings.map((f) =>
                h("li", {}, h("span", { class: "muted" }, `${labelDate(f.at)} · `), f.text),
              ),
            )
          : h("p", { class: "muted" }, "No feelings told since."),
        since.questions.length
          ? h(
              "ul",
              {},
              since.questions.map((q) =>
                h("li", {}, h("span", { class: "muted" }, `Asked ${labelDate(q.at)} · `), q.text),
              ),
            )
          : null,
        since.alerts.length
          ? h(
              "ul",
              {},
              since.alerts.map((a) => h("li", {}, h("span", { class: "chip danger" }, a.kind), " ", a.text)),
            )
          : null,
        h(
          "p",
          { class: "small muted" },
          "From her own check-ins in the Dictora app: what she told, not checked by a doctor.",
        ),
      ]
    : [h("p", { class: "muted" }, "No visit to count from.")];

  // Planned, or done ("Status post right TKR"): a done one is never shown as a plan; its plan is linked.
  const procedureCard = (p: BriefProcedure) => {
    const plan = p.status === "done" ? p.planned : null;
    return h(
      "section",
      { class: "card stack", "data-status": p.status },
      h("h2", {}, icon("clipboard"), p.status === "done" ? " Procedure done" : " Planned procedure"),
      h(
        "p",
        { class: "row between" },
        h("strong", {}, `${p.name}${p.side ? ` (${p.side})` : ""}`),
        sourceButton(p.source),
      ),
      p.status === "done"
        ? h("p", { class: "small" }, `Her notes record it as done: “${p.source.quote}”`)
        : null,
      h("p", { class: "row" }, labelChip(p.source.sourceKey, p.source.label)),
      plan
        ? h(
            "p",
            { class: "row between small" },
            ["Planned", plan.date ? labelDate(plan.date) : null, plan.doctor ? `by ${plan.doctor}` : null]
              .filter(Boolean)
              .join(" "),
            sourceButton(plan, "Open"),
          )
        : null,
    );
  };

  const p = brief.procedure;
  return h(
    "div",
    { class: "stack" },
    h(
      "div",
      { class: "row" },
      brief.demo ? h("span", { class: "badge", title: "Fictional patient and data" }, "Demo data") : null,
      brief.extraction === "rules"
        ? h(
            "span",
            {
              class: "badge rules",
              title: "Stopped medicines and watch-fors: rules only (no AI key, or the AI failed)",
            },
            "Rules mode",
          )
        : h(
            "span",
            {
              class: "badge live",
              title: "Stopped medicines and watch-fors also read by AI, each quote checked",
            },
            brief.extraction === "live" ? "Live AI" : "Live AI (some visits)",
          ),
      h(
        "span",
        { class: "small muted" },
        `${brief.counts.visits} visits, ${brief.counts.items} records · as of ${labelDate(brief.today)}`,
      ),
    ),
    brief.hiddenCount
      ? h(
          "p",
          { class: "chip warn", role: "note" },
          icon("shield"),
          ` Some visits are hidden by the patient (${brief.hiddenCount}).`,
        )
      : null,
    h(
      "div",
      { class: "columns" },
      h(
        "div",
        { class: "stack" },
        section(
          "Problems",
          "stethoscope",
          brief.problems.map((l) => line(l)),
          "No problems recorded.",
        ),
        section(
          "Medicines now",
          "pill",
          brief.medicines.map((l) => line(l)),
          "No current medicines recorded.",
        ),
        section(
          "Allergies",
          "alert",
          brief.allergies.map((l) => line(l)),
          "No allergies recorded.",
        ),
      ),
      h(
        "div",
        { class: "stack" },
        section(
          "Open loops",
          "history",
          brief.loops.map((l) => line(l, loopLead(l))),
          "Nothing left open.",
        ),
        section(
          "Key results",
          "flask",
          brief.results.map((l) => line(l)),
          "No results recorded.",
        ),
        h(
          "section",
          { class: "card stack" },
          h("h2", {}, icon("calendar"), " Since her last visit"),
          sinceBody,
        ),
        p ? procedureCard(p) : null,
      ),
    ),
  );
}
