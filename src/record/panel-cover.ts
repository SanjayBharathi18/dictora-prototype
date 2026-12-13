import { ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { ui } from "../../shared/i18n/ui/p3.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import type {
  ChecklistItem,
  CoverLine,
  CoverResult,
  DraftRequest,
  FactOut,
  RecordRef,
} from "../../shared/schemas/cover.ts";
import type { PanelCtx } from "./panel-ctx.ts";
import { sheetRow } from "./sheet.ts";
import { provenance } from "./source.ts";

type Vars = Record<string, string | number>;
type Tr = (key: string, vars?: Vars) => string;

/** P3's own strings only (not every feature's dictionary), so the doctor's page stays small. */
const trFor =
  (lang: LangCode): Tr =>
  (key, vars = {}) =>
    (ui[key]?.[lang] ?? ui[key]?.["en-IN"] ?? key).replace(/\{(\w+)\}/g, (m, k: string) =>
      k in vars ? String(vars[k]) : m,
    );

/**
 * "Is it covered here?" on a record she shares: the same four answers as her own page, compact,
 * in English (the doctor's screens are English; `coverPanel` answers a doctor in English). Each line keeps its
 * [P]/[N] source with its date, its record label, and its demo or "not known" mark. The papers follow the
 * line that names them, the NPPA table the cost line that points to it, and the draft request for the Arogya
 * Mitra desk (folded) the pre-authorisation answer; it ends "Indicative only; the scheme decides" and names
 * the desk. Hidden visits never reach it (the server leaves them out).
 *
 * Data: `GET /api/record-access/:accessId/cover?procedure=`, served from `coverPanel` after the share
 * check. With no access id (the page opened without a share) it says so and asks for nothing.
 */
export async function renderCover(host: HTMLElement, ctx: PanelCtx): Promise<void> {
  let tr = trFor(ctx.lang);
  // One row in the side card; the four answers open in its sheet (read when cover comes up, not every visit).
  const sheet = sheetRow({ id: "panel-cover", icon: "cover", title: tr("p3.panel.title") });
  replace(host, ...sheet.els);
  const frame = (line: string, ...children: (Node | null)[]) => sheet.set(line, ...children);
  if (!ctx.accessId) return frame(tr("p3.panel.noAccess"));
  frame(
    tr("p3.panel.loading"),
    h(
      "div",
      { class: "rec-skel", role: "status", "aria-label": tr("p3.panel.loading") },
      h("span", { class: "skel" }),
      h("span", { class: "skel" }),
    ),
  );

  const procedure = ctx.procedure?.trim().slice(0, 200) ?? "";
  let res: CoverResult;
  try {
    res = await ctx.api<CoverResult>(
      "GET",
      `/record-access/${encodeURIComponent(ctx.accessId)}/cover${procedure ? `?procedure=${encodeURIComponent(procedure)}` : ""}`,
    );
  } catch (err) {
    const status = err instanceof ApiErr ? err.status : 0;
    const key =
      status === 401 || status === 403
        ? "p3.panel.forbidden"
        : status === 404
          ? "p3.panel.notFound"
          : "p3.panel.failed";
    return frame(tr(key), h("p", { role: "alert" }, tr(key)));
  }
  // The answers in their own language, so the two never mix.
  tr = trFor(res.lang);
  const what = res.procedure?.name ?? res.asked ?? "";
  frame([what, res.hospital?.name].filter(Boolean).join(" at "), ...coverBody(res, tr));
}

/** The line that introduces the papers ("Papers usually asked for…:"): the checklist follows it. */
const PAPERS_LINE = "p3.a4.intro";

function coverBody(res: CoverResult, tr: Tr): (Node | null)[] {
  const facts = new Map(res.facts.map((f) => [f.id, f]));
  const counted = res.checklist.filter((c) => c.status !== "not_needed");
  const found = counted.filter((c) => c.status === "have").length;
  const papersInline = res.answers.some((a) => a.lines.some((l) => l.key === PAPERS_LINE));
  const lines = (list: readonly CoverLine[]) =>
    h(
      "ul",
      { class: "rec-plist" },
      list.flatMap((l) => [
        lineItem(l, facts, tr),
        ...(l.key === PAPERS_LINE ? res.checklist.map((c) => checkItem(c)) : []),
      ]),
    );
  // The NPPA table right under the cost line that points to it; the draft right under "is below".
  const after = (id: string): HTMLElement | null =>
    id === "cost" && res.caps
      ? capsTable(res.caps, tr)
      : id === "preauth" && res.draft
        ? draftItem(res.draft, tr)
        : null;
  return [
    h(
      "p",
      { class: "small" },
      h("strong", {}, res.procedure?.name ?? res.asked ?? "—"),
      res.hospital ? ` at ${res.hospital.name}` : "",
      res.hospital?.demo ? " " : "",
      res.hospital?.demo ? h("span", { class: "badge" }, tr("p3.demo")) : null,
    ),
    ...res.answers.map((a) =>
      h(
        "div",
        { class: "rec-cover-answer", "data-answer": a.id },
        h("h3", {}, a.title),
        lines(a.lines),
        after(a.id),
      ),
    ),
    res.eligibility
      ? h(
          "details",
          { "data-answer": "eligibility" },
          h("summary", {}, res.eligibility.title),
          lines(res.eligibility.lines),
        )
      : null,
    counted.length && !papersInline
      ? h(
          "details",
          { "data-answer": "checklist" },
          h(
            "summary",
            {},
            `${tr("p3.checklist.title")}: ${tr("p3.say.papers", { found, total: counted.length })}`,
          ),
          h(
            "ul",
            { class: "rec-plist" },
            res.checklist.map((c) => checkItem(c)),
          ),
        )
      : null,
    res.draft && !res.answers.some((a) => a.id === "preauth") ? draftItem(res.draft, tr) : null,
    h(
      "p",
      { class: "rec-cover-close small", role: "note" },
      icon("info"),
      h("span", {}, h("strong", {}, res.closing[0] ?? ""), " ", res.closing.slice(1).join(" ")),
    ),
    h("p", { class: "small muted" }, tr("p3.legend")),
  ];
}

/** NPPA's knee-implant caps: the table the cost answer points to ("see the table"). */
function capsTable(caps: NonNullable<CoverResult["caps"]>, tr: Tr): HTMLElement {
  return h(
    "details",
    { "data-answer": "caps" },
    h("summary", {}, tr("p3.caps.title")),
    h(
      "table",
      { class: "data" },
      h("thead", {}, h("tr", {}, h("th", {}, tr("p3.caps.component")), h("th", {}, tr("p3.caps.cap")))),
      h(
        "tbody",
        {},
        caps.map((c) => h("tr", {}, h("td", {}, c.component), h("td", { class: "num" }, c.cap))),
      ),
    ),
  );
}

function recordChip(r: RecordRef): HTMLElement {
  return h(
    "span",
    { class: "rec-cover-src" },
    provenance(r.label.key, r.label.text),
    r.quote ? h("span", { class: "small muted" }, `“${r.quote}”`) : null,
  );
}

function factChip(f: FactOut, tr: Tr): HTMLElement {
  return h(
    "a",
    {
      class: f.tag === "P" ? "chip info" : "chip",
      href: f.sourceUrl,
      target: "_blank",
      rel: "noopener noreferrer",
      title: tr(`p3.tag.${f.tag}`),
    },
    `[${f.tag}] ${f.source}, ${f.dateText}`,
  );
}

function lineItem(l: CoverLine, facts: Map<string, FactOut>, tr: Tr): HTMLElement {
  const chips: HTMLElement[] = [];
  for (const id of l.facts) {
    const f = facts.get(id);
    if (f) chips.push(factChip(f, tr));
  }
  if (l.kind === "demo") chips.push(h("span", { class: "badge" }, tr("p3.demo")));
  if (l.kind === "unknown") chips.push(h("span", { class: "chip warn" }, tr("p3.kind.unknown")));
  return h(
    "li",
    { "data-line": l.key, "data-kind": l.kind },
    h("span", {}, l.text),
    chips.length ? h("span", { class: "chips" }, chips) : null,
    l.record ? recordChip(l.record) : null,
  );
}

function checkItem(c: ChecklistItem): HTMLElement {
  return h(
    "li",
    { class: "rec-check", "data-check": c.id, "data-status": c.status },
    h(
      "span",
      {},
      icon(c.status === "have" ? "checkCircle" : c.status === "missing" ? "x" : "info"),
      h("span", {}, h("strong", {}, c.label), `: ${c.statusText}`, c.detail ? `, ${c.detail}` : ""),
    ),
    c.record ? recordChip(c.record) : null,
  );
}

function draftItem(d: DraftRequest, tr: Tr): HTMLElement {
  const print = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.title = d.title;
    const pre = w.document.createElement("pre");
    pre.style.whiteSpace = "pre-wrap";
    pre.textContent = d.plain;
    w.document.body.append(pre);
    w.focus();
    w.print();
  };
  return h(
    "details",
    { "data-answer": "draft" },
    h("summary", {}, tr("p3.draft.title")),
    h(
      "ul",
      { class: "rec-plist", lang: "en" },
      h("li", {}, h("strong", {}, d.title), `, ${d.to}`),
      d.lines.map((l) =>
        h(
          "li",
          {},
          h("span", {}, h("strong", {}, l.label), ": ", l.text),
          l.source ? h("span", { class: "rec-plist-sub" }, l.source) : null,
        ),
      ),
      h("li", {}, d.request),
    ),
    h(
      "div",
      { class: "row" },
      h("button", { class: "btn sm", type: "button", onclick: print }, icon("printer"), tr("p3.draft.print")),
    ),
  );
}
