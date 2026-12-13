import { ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { t, type Vars } from "../../shared/i18n/t.ts";
import type { P5Key } from "../../shared/i18n/ui/p5.ts";
import { procedureById } from "../../shared/record/procedures.ts";
import type {
  FeatureRow,
  Interval,
  ProgressPoint,
  ShownCase,
  Since,
  SimilarResult,
} from "../../shared/schemas/similar.ts";
import {
  describe,
  EXPLAIN_ORDER,
  jointOf,
  phraseText,
  summaryPhrase,
  type Joint,
} from "../../shared/similar/explain.ts";
import type { PanelCtx } from "./panel-ctx.ts";
import { sheetRow } from "./sheet.ts";
import { provenance } from "./source.ts";

/**
 * "Patients like her" on the shared record (P5), for doctor B, in English: how past patients like
 * her did after the procedure at this doctor's hospital. It is for doctors only: her app has no such screen.
 * De-identified, consented, shown only for groups of k or more, labelled as demo data. Nothing from
 * what she hid, nothing if she said no to the one-time notice her app used to ask, and nothing but the reason
 * when fewer than k are similar.
 *
 * Data: `SimilarResult` from `GET /api/record-access/:accessId/similar?procedure=` (the share serves
 * `similarPanel`). The procedure select asks again for any curated procedure.
 */

/** P5's fixed phrases in English: the panel is English. */
const en = (key: P5Key, vars?: Vars) => t(key, "en-IN", vars);

const INTERVALS: readonly Interval[] = ["2w", "6w", "3m", "1y"];
const SINCE: Record<Since, P5Key> = { "6m": "p5.since.6m", "1y": "p5.since.1y", "6m+": "p5.since.6mPlus" };
const DASH = "—";

const procedureName = (id: string) => procedureById(id)?.name ?? id;

const list = (phrases: ShownCase["matches"]) => phrases.map((p) => phraseText(p, "en-IN")).join(", ");

/** What a state without cases says (the doctor-only ones included). */
function stateLine(r: SimilarResult): string | null {
  switch (r.status) {
    case "declined":
      return "She said no to comparing her record, so nothing is shown.";
    case "no_procedure":
      return "No procedure is planned in her notes. Pick one to compare.";
    case "no_hospital":
      return "Past patients are compared within the viewing doctor's hospital. Signed in as a guest, there is none to compare with.";
    case "too_few":
      return `Fewer than ${r.k} similar past patients at ${r.hospital?.name ?? "this hospital"}, so nothing is shown.`;
    case "excluded":
      return "Not shown for patients under 18.";
    case "ok":
      return null;
  }
}

function labels(r: SimilarResult): HTMLElement {
  return h(
    "div",
    { class: "chips" },
    r.labels.demo ? h("span", { class: "chip warn" }, icon("info"), en("p5.label.demo")) : null,
    h("span", { class: "chip info" }, icon("shield"), en("p5.label.deid", { k: r.k })),
  );
}

function procedureSelect(r: SimilarResult, pick: (id: string) => void): HTMLElement {
  const current = r.procedure?.id ?? "";
  const select = h(
    "select",
    { class: "text" },
    current ? null : h("option", { value: "", selected: true, disabled: true }, "Pick a procedure"),
    r.procedures.map((p) =>
      h(
        "option",
        { value: p.id, selected: p.id === current },
        `${procedureName(p.id)}${p.planned ? " (planned in her notes)" : ""}`,
      ),
    ),
  );
  select.addEventListener("change", () => {
    if (select.value) pick(select.value);
  });
  return h("label", { class: "field" }, "Procedure", select);
}

/** The procedure and hospital compared, where the procedure comes from, and the picker. */
function about(r: SimilarResult, pick: (id: string) => void): HTMLElement {
  const pr = r.procedure;
  const canPick =
    r.procedures.length > 0 && (r.status === "ok" || r.status === "too_few" || r.status === "no_procedure");
  return h(
    "div",
    { class: "stack" },
    pr && r.hospital ? h("p", {}, h("strong", {}, procedureName(pr.id)), ` at ${r.hospital.name}`) : null,
    pr?.from === "record"
      ? h(
          "p",
          { class: "small" },
          "Planned in her notes ",
          pr.label ? provenance(pr.label.key, pr.label.text) : null,
          pr.sourceText ? h("span", { class: "muted" }, ` “${pr.sourceText}”`) : null,
        )
      : pr
        ? h("p", { class: "small muted" }, "Picked here; not planned in her notes.")
        : null,
    canPick ? procedureSelect(r, pick) : null,
  );
}

function progressTable(c: ShownCase): HTMLElement {
  const cells = (pt: ProgressPoint | undefined) => [
    pt?.walking ? en(`p5.walking.${pt.walking}`) : DASH,
    pt?.pain ? en(`p5.pain.${pt.pain}`) : DASH,
    pt?.stairs ? en(`p5.stairs.${pt.stairs}`) : DASH,
    pt?.daily ? en(`p5.daily.${pt.daily}`) : DASH,
  ];
  return h(
    "table",
    { class: "data" },
    h("caption", { class: "visually-hidden" }, `Patient ${c.n}: progress after surgery`),
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        ["After", "Walking", "Pain", "Stairs", "Daily activities"].map((x) => h("th", { scope: "col" }, x)),
      ),
    ),
    h(
      "tbody",
      {},
      INTERVALS.map((at) =>
        h(
          "tr",
          {},
          h("th", { scope: "row" }, en(`p5.at.${at}`)),
          cells(c.progress.find((p) => p.at === at)).map((v) => h("td", {}, v)),
        ),
      ),
    ),
  );
}

function caseCard(c: ShownCase, joint: Joint): HTMLElement {
  // Every detail the case shows, as masking left it; "like her" and "different" compare with hers.
  const shown = EXPLAIN_ORDER.flatMap((name) => {
    const p = describe(c.features, name, joint);
    return p ? [phraseText(p, "en-IN")] : [];
  });
  return h(
    "article",
    { class: "rec-case", "data-case": c.n },
    h(
      "div",
      { class: "row between" },
      h("h4", {}, `Patient ${c.n}`),
      h("span", { class: "chip verified num" }, `${c.similarity}% similar`),
    ),
    h("p", { class: "small" }, shown.join(", ")),
    h("p", { class: "small muted" }, icon("clock"), " ", en(SINCE[c.since])),
    c.matches.length ? h("p", { class: "small" }, h("strong", {}, "Like her: "), list(c.matches)) : null,
    c.differs.length ? h("p", { class: "small" }, h("strong", {}, "Different: "), list(c.differs)) : null,
    progressTable(c),
  );
}

/** Her details compared, each with its source; nothing from what she hid. */
function details(rows: readonly FeatureRow[]): HTMLElement {
  return h(
    "details",
    {},
    h("summary", {}, "Her details compared"),
    h(
      "ul",
      { class: "rec-plist" },
      rows.map((row) =>
        h(
          "li",
          {},
          h("strong", {}, `${en(`p5.feat.${row.feature}`)}: `),
          row.phrase ? phraseText(row.phrase, "en-IN") : h("span", { class: "muted" }, "not in her record"),
          row.source
            ? h(
                "span",
                { class: "small" },
                " ",
                row.source.kind === "profile"
                  ? h("span", { class: "chip" }, "Her profile")
                  : row.source.label
                    ? provenance(row.source.label.key, row.source.label.text)
                    : h("span", { class: "chip" }, "Her record"),
                row.source.quote ? h("span", { class: "muted" }, ` “${row.source.quote}”`) : null,
              )
            : null,
        ),
      ),
    ),
    h("p", { class: "small muted" }, "Her medicines are never used."),
  );
}

function content(r: SimilarResult, pick: (id: string) => void): (Node | null)[] {
  const line = stateLine(r);
  if (line) return [about(r, pick), h("p", { class: r.status === "too_few" ? "" : "muted" }, line)];
  const joint = jointOf(r.procedure?.id ?? "tkr");
  const missing = r.cases.some(
    (c) =>
      c.progress.length < INTERVALS.length ||
      c.progress.some((p) => !p.walking || !p.pain || !p.stairs || !p.daily),
  );
  return [
    about(r, pick),
    r.summary ? h("p", {}, h("strong", {}, phraseText(summaryPhrase(r.summary), "en-IN"))) : null,
    r.summary ? h("p", { class: "small muted" }, `Showing ${r.cases.length} of ${r.summary.n}.`) : null,
    ...r.cases.map((c) => caseCard(c, joint)),
    missing ? h("p", { class: "small muted" }, en("p5.dash")) : null,
    r.someHidden
      ? h(
          "p",
          { class: "small muted" },
          `Some past patients here are not shown: fewer than ${r.k} share their details.`,
        )
      : null,
    details(r.features),
  ];
}

/** The closed card's one line: where the comparison stands. */
function gist(r: SimilarResult): string {
  switch (r.status) {
    case "declined":
      return "She said no to comparing her record";
    case "no_procedure":
      return "No procedure planned in her notes";
    case "no_hospital":
      return "Compared within a doctor's hospital: none for a guest";
    case "too_few":
      return `Fewer than ${r.k} similar past patients here`;
    case "excluded":
      return "Not shown for patients under 18";
    case "ok":
      return r.summary
        ? phraseText(summaryPhrase(r.summary), "en-IN")
        : `${r.cases.length} similar past patients`;
  }
}

export async function renderSimilar(host: HTMLElement, ctx: PanelCtx): Promise<void> {
  let procedure = ctx.procedure?.trim() || null;
  // One row in the side card; the comparison opens in its sheet (a rare look, not part of every visit).
  const sheet = sheetRow({ id: "panel-similar", icon: "similar", title: "Patients like her" });
  replace(host, ...sheet.els);
  const frame = (line: string, r: SimilarResult | null, ...body: (Node | null)[]) =>
    sheet.set(line, r ? labels(r) : null, ...body);

  if (!ctx.accessId) {
    frame("Open this from a record a patient shared with you", null);
    return;
  }

  const draw = async (): Promise<void> => {
    frame(
      "Loading…",
      null,
      h(
        "div",
        { class: "rec-skel", role: "status", "aria-label": "Loading" },
        h("span", { class: "skel" }),
        h("span", { class: "skel" }),
      ),
    );
    const q = procedure ? `?procedure=${encodeURIComponent(procedure)}` : "";
    let r: SimilarResult;
    try {
      r = await ctx.api<SimilarResult>(
        "GET",
        `/record-access/${encodeURIComponent(ctx.accessId)}/similar${q}`,
      );
    } catch (err) {
      frame(
        "Couldn't load similar patients",
        null,
        h(
          "p",
          { class: "rec-error", role: "alert" },
          err instanceof ApiErr
            ? [err.message, err.hint].filter(Boolean).join(" ")
            : "Couldn't load similar patients.",
        ),
        h(
          "button",
          { class: "btn sm", type: "button", onclick: () => void draw() },
          icon("reset"),
          "Try again",
        ),
      );
      return;
    }
    const pick = (id: string) => {
      procedure = id;
      void draw();
    };
    frame(gist(r), r, ...content(r, pick));
  };
  await draw();
}
