import { h, icon, type IconName } from "../../lib/dom.ts";
import { sourceChip } from "../../lib/label-chip.ts";
import { toast } from "../../lib/toast.ts";
import type {
  ChecklistItem,
  CoverAnswer,
  CoverLine,
  CoverResult,
  DraftRequest,
  FactOut,
} from "../../../shared/schemas/cover.ts";
import type { ViewCtx } from "../ctx.ts";
import { openSheet } from "./nearby-cards.ts";

/** Each answer's icon tile. */
const ICONS: Record<CoverAnswer["id"], IconName> = {
  cashless: "cover",
  procedure: "stethoscope",
  cost: "shield",
  preauth: "clipboard",
  eligibility: "userPlus",
};

/** A helpline number in a sentence becomes a link that calls it ("SAST helpline 1800 425 8330"). */
function withPhones(text: string): (string | HTMLElement)[] {
  return text
    .split(/(\+?\d[\d ]{1,14}\d)/)
    .map((part, i) =>
      i % 2 ? h("a", { class: "mono", href: `tel:${part.replace(/\s/g, "")}` }, part) : part,
    );
}

/** A fact as a quiet link to its source: "News report: The Hindu, March 2026". */
function factLink(f: FactOut, tr: ViewCtx["t"]): HTMLElement {
  return h(
    "a",
    { class: "src", href: f.sourceUrl, target: "_blank", rel: "noopener noreferrer" },
    icon("open"),
    `${tr(`p3.tag.${f.tag}`)}: ${f.source}, ${f.dateText}`,
  );
}

/** Where a line comes from: its facts, demo data, a gap, or her record with the words quoted. */
function lineSources(l: CoverLine, facts: Map<string, FactOut>, tr: ViewCtx["t"]): HTMLElement | null {
  const links = l.facts.flatMap((id) => {
    const f = facts.get(id);
    return f ? [factLink(f, tr)] : [];
  });
  const parts = [
    ...links,
    l.kind === "demo" ? h("span", { class: "src" }, icon("info"), tr("p3.demo")) : null,
    l.kind === "unknown" ? h("span", { class: "chip warn" }, tr("p3.kind.unknown")) : null,
    l.record ? sourceChip(l.record.label) : null,
    l.record?.quote ? h("blockquote", { class: "mono", lang: "en" }, l.record.quote) : null,
  ].filter((p): p is HTMLElement => p !== null);
  return parts.length ? h("div", { class: "cov-srcs" }, parts) : null;
}

/**
 * The top of the answer: "Indicative only; the scheme decides", then its headline (the first line of
 * "Is the operation covered?") and that line's source.
 */
export function verdict(res: CoverResult, tr: ViewCtx["t"], id: string): (HTMLElement | null)[] {
  const facts = new Map(res.facts.map((f) => [f.id, f]));
  const line = res.answers.find((a) => a.id === "procedure")?.lines[0] ?? res.answers[0]?.lines[0] ?? null;
  return [
    h("p", { class: "cov-indic" }, icon("alert"), h("span", {}, res.closing[0] ?? tr("p3.closing"))),
    h("h2", { id, class: "cov-head" }, line?.text ?? tr("p3.noProc")),
    line ? lineSources(line, facts, tr) : null,
  ];
}

/**
 * The rest of the answer: the four sourced answers and her eligibility as rows that open, line
 * by line with each line's sources (the papers usually asked for sit in "Help with pre-authorisation", the
 * implant caps in "Anything to pay?"); the hand-off to the Arogya Mitra desk with its draft request to print
 * or copy; and every fact's source.
 */
export function answerParts(
  res: CoverResult,
  t: ViewCtx["t"],
  guard: (fn: () => Promise<unknown>) => () => void,
  root: HTMLElement,
): HTMLElement[] {
  // P3's own keys go through `tr`; `src/me/views/cover.test.ts` checks them against the p3 dictionary.
  const tr = t;
  const facts = new Map(res.facts.map((f) => [f.id, f]));

  const lineItem = (l: CoverLine) =>
    h("li", { "data-line": l.key, "data-kind": l.kind }, h("p", {}, l.text), lineSources(l, facts, tr));

  const checklist = (items: readonly ChecklistItem[]) =>
    h(
      "ul",
      { class: "cov-check", "aria-label": tr("p3.checklist.title") },
      items.map((c) =>
        h(
          "li",
          { "data-check": c.id, "data-status": c.status },
          icon(c.status === "have" ? "checkCircle" : c.status === "missing" ? "x" : "info"),
          h(
            "span",
            { class: "cov-check-t" },
            h("strong", {}, c.label),
            h("span", {}, c.statusText),
            c.detail ? h("small", {}, c.detail) : null,
            c.record ? sourceChip(c.record.label) : null,
          ),
        ),
      ),
    );

  const caps = (list: NonNullable<CoverResult["caps"]>) =>
    h(
      "table",
      { class: "data cov-caps" },
      h("caption", {}, tr("p3.caps.title")),
      h("thead", {}, h("tr", {}, h("th", {}, tr("p3.caps.component")), h("th", {}, tr("p3.caps.cap")))),
      h(
        "tbody",
        {},
        list.map((c) => h("tr", {}, h("td", {}, c.component), h("td", { class: "num mono" }, c.cap))),
      ),
    );

  const item = (a: CoverAnswer, extra: HTMLElement | null = null) =>
    h(
      "details",
      { class: "cov-q", "data-answer": a.id },
      h(
        "summary",
        {},
        h("span", { class: "sv-ri" }, icon(ICONS[a.id])),
        h("span", { class: "cov-q-t" }, a.title),
        icon("expand"),
      ),
      h("div", { class: "cov-q-in" }, h("ul", { class: "cov-lines" }, a.lines.map(lineItem)), extra),
    );

  const draftSheet = (d: DraftRequest) => {
    const print = () => {
      const w = window.open("", "_blank");
      if (!w) return toast(tr("p3.draft.popup"), { tone: "warn" });
      w.document.title = d.title;
      const pre = w.document.createElement("pre");
      pre.style.whiteSpace = "pre-wrap";
      pre.textContent = d.plain;
      w.document.body.append(pre);
      w.focus();
      w.print();
    };
    const copy = guard(async () => {
      await navigator.clipboard.writeText(d.plain);
      toast(tr("p3.draft.copied"));
    });
    openSheet(
      root,
      { title: tr("p3.draft.title"), close: t("me.close"), sub: tr("p3.draft.note") },
      // In English: the desk reads it. Every line says where it comes from.
      h(
        "article",
        { class: "cov-draft", lang: "en" },
        h("h3", {}, d.title),
        h("p", {}, d.to),
        h(
          "dl",
          {},
          d.lines.flatMap((l) => [
            h("dt", {}, l.label),
            h("dd", {}, h("span", {}, l.text), l.source ? h("small", {}, l.source) : null),
          ]),
        ),
        h("p", {}, d.request),
        h("p", { class: "src" }, d.footer),
      ),
      h(
        "div",
        { class: "cov-acts" },
        h(
          "button",
          { class: "btn primary", type: "button", onclick: print },
          icon("printer"),
          tr("p3.draft.print"),
        ),
        h("button", { class: "btn", type: "button", onclick: copy }, icon("copy"), tr("p3.draft.copy")),
      ),
    );
  };

  const draft = res.draft;
  const extraFor = (a: CoverAnswer) =>
    a.id === "preauth" && res.checklist.length
      ? checklist(res.checklist)
      : a.id === "cost" && res.caps
        ? caps(res.caps)
        : null;
  return [
    h(
      "section",
      { class: "sv-sec", "aria-labelledby": "p3-more" },
      h("h2", { id: "p3-more" }, tr("p3.answer.title")),
      h(
        "div",
        { class: "cov-qs" },
        res.answers.map((a) => item(a, extraFor(a))),
        res.eligibility ? item(res.eligibility) : null,
      ),
    ),
    // Handed to a desk: where to ask, with the helplines to call, and the request to take there.
    h(
      "section",
      { class: "sv-card cov-desk", "data-answer": "draft" },
      h(
        "div",
        { class: "cov-desk-top" },
        h("span", { class: "sv-ri" }, icon("handshake")),
        h("p", {}, withPhones(res.closing[1] ?? "")),
      ),
      draft
        ? h(
            "button",
            { class: "btn block", type: "button", onclick: () => draftSheet(draft) },
            icon("file"),
            tr("p3.draft.title"),
          )
        : null,
    ),
    h(
      "footer",
      { class: "sv-foot" },
      h(
        "details",
        { "data-answer": "sources" },
        h("summary", {}, tr("p3.sources.title", { n: res.facts.length }), icon("expand")),
        h(
          "ul",
          { class: "sv-foot-in cov-facts" },
          res.facts.map((f) =>
            h("li", { "data-fact": f.id }, h("span", { lang: "en" }, f.text), factLink(f, tr)),
          ),
        ),
      ),
    ),
  ];
}
