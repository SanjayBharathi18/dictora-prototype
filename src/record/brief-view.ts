import { h, icon } from "../lib/dom.ts";
import { labelDate } from "../../shared/record/provenance.ts";
import type { Brief, BriefLine, BriefProcedure, LineMode, OpenLoop } from "../../shared/schemas/record.ts";
import { emergencyWords, indiaDay } from "../inbox/inbox-text.ts";
import { sourceButton, type OpenSource } from "./source.ts";

/** Lines shown before "N more": the rest are one tap away. */
const SHOWN = 3;

const LOOP: Record<OpenLoop["kind"], { words: string; tone: string }> = {
  test: { words: "Test pending", tone: "warn" },
  referral: { words: "Referral open", tone: "info" },
  follow_up: { words: "Follow-up", tone: "info" },
  stopped: { words: "Stopped", tone: "danger" },
  watch: { words: "Watch for", tone: "warn" },
};

const loopBadge = (l: OpenLoop) =>
  h(
    "span",
    { class: `badge ${LOOP[l.kind].tone}` },
    l.kind === "follow_up" && l.due ? `Follow-up due ${labelDate(l.due)}` : LOOP[l.kind].words,
  );

/** A line the rules (no AI) or the AI found in the doctor's words says so beside its source. */
function modeTag(mode: LineMode): HTMLElement | null {
  if (mode === "rules")
    return h(
      "span",
      { class: "badge", title: "Found by rules over the doctor's own words (no AI)" },
      "Rules mode",
    );
  if (mode === "live")
    return h(
      "span",
      { class: "badge ai", title: "Found by AI; its quote was checked against the doctor's words" },
      "AI-found",
    );
  return null;
}

/** Her brief's mode in one badge: rules only, or AI with each quote checked. Demo data is in the header. */
function modeBadge(brief: Brief): HTMLElement {
  return brief.extraction === "rules"
    ? h(
        "span",
        {
          class: "badge",
          title: "Stopped medicines and watch-fors: rules only (no AI key, or the AI failed)",
        },
        "Rules mode",
      )
    : h(
        "span",
        { class: "badge ai", title: "Stopped medicines and watch-fors also read by AI, each quote checked" },
        brief.extraction === "live" ? "Live AI" : "Live AI (some visits)",
      );
}

/**
 * The next-doctor brief as the consult's "Her record, in brief": one row per kind, in the order the next
 * doctor needs them (what is still open, what changed since her last visit, her allergies, then problems,
 * medicines, the procedure and results). Every line names its source and opens it.
 */
export function briefView(brief: Brief, open: OpenSource): HTMLElement {
  /** One line: what it says, its detail, then where it comes from (a button that opens it). */
  const line = (l: BriefLine, lead: HTMLElement | null = null) =>
    h(
      "li",
      { class: "rec-it", "data-id": l.id },
      h("span", { class: "rec-it-text" }, lead, lead ? " " : null, l.text),
      l.detail ? h("span", { class: "rec-it-detail" }, l.detail) : null,
      h(
        "span",
        { class: "rec-it-src" },
        sourceButton(l, open),
        modeTag(l.mode),
        l.also.length
          ? h(
              "details",
              { class: "rec-also" },
              h("summary", {}, `${l.also.length} more ${l.also.length === 1 ? "source" : "sources"}`),
              h(
                "span",
                { class: "rec-also-list" },
                l.also.map((a) => sourceButton(a, open)),
              ),
            )
          : null,
      ),
    );

  /** A row's lines, the first few shown and the rest folded under "N more". */
  const lines = (items: HTMLElement[], empty: string, more = "more") => {
    if (!items.length) return h("p", { class: "rec-none" }, empty);
    if (items.length <= SHOWN + 1) return h("ul", { class: "rec-its" }, items);
    return h(
      "div",
      {},
      h("ul", { class: "rec-its" }, items.slice(0, SHOWN)),
      h(
        "details",
        { class: "rec-more" },
        h("summary", {}, `${items.length - SHOWN} ${more}`),
        h("ul", { class: "rec-its" }, items.slice(SHOWN)),
      ),
    );
  };

  const row = (label: string, body: Node) => [h("dt", {}, label), h("dd", {}, body)];

  const since = brief.since;
  // A question that raised an emergency alert is shown once, as the alert.
  const alerted = new Set(since?.alerts.map((a) => a.text.trim()) ?? []);
  const sinceBody = since
    ? h(
        "div",
        { class: "rec-since" },
        h(
          "div",
          { class: "rec-it" },
          h(
            "span",
            { class: "rec-it-text" },
            since.atViewerHospital ? "Her last visit at your hospital." : "Her last visit.",
          ),
          since.from ? h("span", { class: "rec-it-src" }, sourceButton(since.from, open)) : null,
        ),
        h(
          "p",
          { class: "rec-doses" },
          `Doses since: ${since.doses.taken} taken, ${since.doses.notTaken} not taken, ${since.doses.unsure} unsure.`,
        ),
        since.alerts.map((a) =>
          h(
            "p",
            { class: "rec-alert" },
            h("span", { class: "badge danger" }, icon("siren", { fill: true }), emergencyWords(a.kind)),
            ` ${indiaDay(a.at)}: “${a.text}”`,
          ),
        ),
        since.feelings.length
          ? h(
              "ul",
              { class: "rec-its" },
              since.feelings.map((f) =>
                h(
                  "li",
                  { class: "rec-it" },
                  h("span", { class: "rec-it-text" }, `“${f.text}”`),
                  h("span", { class: "rec-it-detail" }, `She felt, ${indiaDay(f.at)}`),
                ),
              ),
            )
          : h("p", { class: "rec-it-detail" }, "She has told nothing about how she feels since."),
        since.questions.some((q) => !alerted.has(q.text.trim()))
          ? h(
              "ul",
              { class: "rec-its" },
              since.questions
                .filter((q) => !alerted.has(q.text.trim()))
                .map((q) =>
                  h(
                    "li",
                    { class: "rec-it" },
                    h("span", { class: "rec-it-text" }, `“${q.text}”`),
                    h("span", { class: "rec-it-detail" }, `She asked, ${indiaDay(q.at)}`),
                  ),
                ),
            )
          : null,
        h(
          "span",
          { class: "rec-it-src" },
          h(
            "span",
            { class: "src" },
            icon("person"),
            "Her check-ins in the Dictora app, not checked by a doctor",
          ),
        ),
      )
    : h("p", { class: "rec-none" }, "No visit to count from yet.");

  // Planned, or done ("Status post right TKR"): a done one is never shown as a plan; its plan is linked.
  const procedure = (p: BriefProcedure) => {
    const plan = p.status === "done" ? p.planned : null;
    return h(
      "ul",
      { class: "rec-its" },
      h(
        "li",
        { class: "rec-it", "data-status": p.status },
        h(
          "span",
          { class: "rec-it-text" },
          `${p.name}${p.side ? ` (${p.side})` : ""} `,
          h(
            "span",
            { class: `badge ${p.status === "done" ? "ok" : "info"}` },
            p.status === "done" ? "Done" : "Planned",
          ),
        ),
        p.status === "done"
          ? h("span", { class: "rec-it-detail" }, `Her notes record it as done: “${p.source.quote}”`)
          : null,
        h("span", { class: "rec-it-src" }, sourceButton(p.source, open)),
        plan
          ? h(
              "span",
              { class: "rec-it-src" },
              h(
                "span",
                { class: "rec-it-detail" },
                ["Planned", plan.date ? labelDate(plan.date) : null, plan.doctor ? `by ${plan.doctor}` : null]
                  .filter(Boolean)
                  .join(" "),
              ),
              sourceButton(plan, open),
            )
          : null,
      ),
    );
  };

  return h(
    "div",
    { class: "rec-brief" },
    h("div", { class: "row-h" }, h("h2", { id: "brief-title" }, "Her record, in brief"), modeBadge(brief)),
    h(
      "dl",
      { class: "kv rec-kv", "aria-labelledby": "brief-title" },
      row(
        "Open loops",
        lines(
          brief.loops.map((l) => line(l, loopBadge(l))),
          "Nothing left open.",
        ),
      ),
      row(since ? `Since ${indiaDay(since.since)}` : "Since last visit", sinceBody),
      row(
        brief.allergies.length > 1 ? "Allergies" : "Allergy",
        brief.allergies.length
          ? h(
              "ul",
              { class: "rec-its rec-allergies" },
              brief.allergies.map((l) => line(l)),
            )
          : h("p", { class: "rec-none" }, "No allergies recorded."),
      ),
      row(
        "Problems",
        lines(
          brief.problems.map((l) => line(l)),
          "No problems recorded.",
        ),
      ),
      row(
        "Medicines",
        lines(
          brief.medicines.map((l) => line(l)),
          "No current medicines recorded.",
        ),
      ),
      brief.procedure ? row("Procedure", procedure(brief.procedure)) : null,
      row(
        "Results",
        lines(
          brief.results.map((l) => line(l)),
          "No results recorded.",
          "more results",
        ),
      ),
    ),
    h(
      "p",
      { class: "why" },
      `${brief.counts.visits} ${brief.counts.visits === 1 ? "visit" : "visits"} and ${brief.counts.items} ${brief.counts.items === 1 ? "record" : "records"}, as of ${labelDate(brief.today)}.`,
    ),
  );
}
