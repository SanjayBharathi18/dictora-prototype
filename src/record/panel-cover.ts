import { ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { ui } from "../../shared/i18n/ui/p3.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import type { SourceKey } from "../../shared/schemas/platform.ts";
import type {
  ChecklistItem,
  CoverLine,
  CoverResult,
  DraftRequest,
  FactOut,
  RecordRef,
} from "../../shared/schemas/cover.ts";
import type { PanelCtx } from "./panel-ctx.ts";

type Vars = Record<string, string | number>;
type Tr = (key: string, vars?: Vars) => string;

/** Each source label keeps one look everywhere (C19): the same chips as `LABEL_CHIP` in the patient app. */
const LABEL_CHIP: Record<SourceKey, string> = {
  doctor_confirmed: "verified",
  transcript: "info",
  patient_recording: "ai",
  ai_read_upload: "ai",
  abha_demo: "info",
  guest_note: "warn",
};

/** P3's own strings only (not every feature's dictionary), so the doctor's page stays small. */
const trFor =
  (lang: LangCode): Tr =>
  (key, vars = {}) =>
    (ui[key]?.[lang] ?? ui[key]?.["en-IN"] ?? key).replace(/\{(\w+)\}/g, (m, k: string) =>
      k in vars ? String(vars[k]) : m,
    );

/**
 * "Is it covered here?" on a record she shares (CH-13.R6.2): the same four answers as her own page, compact,
 * in English (the doctor's screens are English; `coverPanel` answers a doctor in English). Each line keeps its
 * [P]/[N] source with its date, its record label (C19), and its demo or "not known" mark; the checklist and the
 * draft request for the Arogya Mitra desk fold away; it ends "Indicative only; the scheme decides" and names
 * the desk (C21). Hidden visits never reach it (the server leaves them out, C18).
 *
 * Data: `GET /api/record-access/:accessId/cover?procedure=`, served by CH-10 from `coverPanel` after its share
 * check. With no access id (the page opened without a share) it says so and asks for nothing.
 */
export async function renderCover(host: HTMLElement, ctx: PanelCtx): Promise<void> {
  let tr = trFor(ctx.lang);
  const frame = (...children: (Node | null)[]) =>
    h(
      "section",
      { class: "card stack", "aria-labelledby": "panel-cover", "data-access": ctx.accessId },
      h("h2", { id: "panel-cover" }, icon("shield"), " ", tr("p3.panel.title")),
      ...children,
    );
  if (!ctx.accessId) return replace(host, frame(h("p", { class: "muted" }, tr("p3.panel.noAccess"))));
  replace(host, frame(h("p", { class: "muted", role: "status" }, tr("p3.panel.loading"))));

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
    return replace(host, frame(h("p", { role: "alert" }, tr(key))));
  }
  // The frame in the answer's own language, so the two never mix.
  tr = trFor(res.lang);
  replace(host, frame(...coverBody(res, tr)));
}

function coverBody(res: CoverResult, tr: Tr): (Node | null)[] {
  const facts = new Map(res.facts.map((f) => [f.id, f]));
  const counted = res.checklist.filter((c) => c.status !== "not_needed");
  const found = counted.filter((c) => c.status === "have").length;
  const lines = (list: readonly CoverLine[]) =>
    h(
      "ul",
      { class: "me-lines" },
      list.map((l) => lineItem(l, facts, tr)),
    );
  return [
    h(
      "p",
      { class: "small" },
      h("strong", {}, res.procedure?.name ?? res.asked ?? "—"),
      res.hospital ? ` · ${res.hospital.name}` : "",
      res.hospital?.demo ? " " : "",
      res.hospital?.demo ? h("span", { class: "chip" }, tr("p3.demo")) : null,
    ),
    ...res.answers.map((a) =>
      h("div", { class: "stack", "data-answer": a.id }, h("h3", {}, a.title), lines(a.lines)),
    ),
    res.eligibility
      ? h(
          "details",
          { "data-answer": "eligibility" },
          h("summary", {}, res.eligibility.title),
          lines(res.eligibility.lines),
        )
      : null,
    counted.length
      ? h(
          "details",
          { "data-answer": "checklist" },
          h(
            "summary",
            {},
            `${tr("p3.checklist.title")} · ${tr("p3.say.papers", { found, total: counted.length })}`,
          ),
          h(
            "ul",
            { class: "me-lines" },
            res.checklist.map((c) => checkItem(c)),
          ),
        )
      : null,
    res.draft ? draftItem(res.draft, tr) : null,
    h(
      "p",
      { class: "small", role: "note" },
      icon("info"),
      " ",
      h("strong", {}, res.closing[0] ?? ""),
      " ",
      res.closing.slice(1).join(" "),
    ),
    h("p", { class: "small muted" }, tr("p3.legend")),
  ];
}

function recordChip(r: RecordRef): HTMLElement {
  return h(
    "span",
    { class: "chips" },
    h("span", { class: `chip ${LABEL_CHIP[r.label.key]}` }, r.label.text),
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
    `[${f.tag}] ${f.source} · ${f.dateText}`,
  );
}

function lineItem(l: CoverLine, facts: Map<string, FactOut>, tr: Tr): HTMLElement {
  const chips: HTMLElement[] = [];
  for (const id of l.facts) {
    const f = facts.get(id);
    if (f) chips.push(factChip(f, tr));
  }
  if (l.kind === "demo") chips.push(h("span", { class: "chip" }, tr("p3.demo")));
  if (l.kind === "unknown") chips.push(h("span", { class: "chip warn" }, tr("p3.kind.unknown")));
  return h(
    "li",
    { class: "stack", "data-line": l.key, "data-kind": l.kind },
    h("span", { class: "small" }, l.text),
    chips.length ? h("span", { class: "chips" }, chips) : null,
    l.record ? recordChip(l.record) : null,
  );
}

function checkItem(c: ChecklistItem): HTMLElement {
  return h(
    "li",
    { class: "stack", "data-check": c.id, "data-status": c.status },
    h(
      "span",
      { class: "small" },
      icon(c.status === "have" ? "checkCircle" : c.status === "missing" ? "x" : "info"),
      " ",
      h("strong", {}, c.label),
      " · ",
      c.statusText,
      c.detail ? ` · ${c.detail}` : "",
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
      { class: "me-lines", lang: "en" },
      h("li", { class: "small" }, h("strong", {}, d.title), " · ", d.to),
      d.lines.map((l) =>
        h(
          "li",
          { class: "stack small" },
          h("span", {}, h("strong", {}, l.label), ": ", l.text),
          l.source ? h("span", { class: "muted" }, l.source) : null,
        ),
      ),
      h("li", { class: "small" }, d.request),
    ),
    h(
      "div",
      { class: "row" },
      h("button", { class: "btn sm", type: "button", onclick: print }, icon("printer"), tr("p3.draft.print")),
    ),
  );
}
