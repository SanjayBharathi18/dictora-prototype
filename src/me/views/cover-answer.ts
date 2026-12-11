import { h, icon } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import type {
  ChecklistItem,
  CoverAnswer,
  CoverLine,
  CoverResult,
  DraftRequest,
  FactOut,
  RecordRef,
} from "../../../shared/schemas/cover.ts";
import type { ViewCtx } from "../ctx.ts";
import { LABEL_CHIP } from "./record.ts";

/**
 * Step 4 of `#/cover`, below Play (CH-13.R5): the sourced answers and her eligibility, line by line with
 * each line's facts; the papers usually asked for; the draft request for the Arogya Mitra desk; the caps;
 * "Indicative only; the scheme decides" (C21); and every fact's source.
 */
export function answerParts(
  res: CoverResult,
  t: ViewCtx["t"],
  guard: (fn: () => Promise<unknown>) => () => void,
): (HTMLElement | null)[] {
  // P3's own keys go through `tr`; `src/me/views/cover.test.ts` checks them against the p3 dictionary.
  const tr = t;
  const facts = new Map(res.facts.map((f) => [f.id, f]));

  function recordChip(r: RecordRef) {
    return h(
      "span",
      { class: "stack" },
      h("span", { class: `chip ${LABEL_CHIP[r.label.key]}` }, icon("shield"), r.label.text),
      r.quote ? h("span", { class: "small muted" }, `“${r.quote}”`) : null,
    );
  }

  function factChip(f: FactOut) {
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

  function lineItem(l: CoverLine) {
    const chips: HTMLElement[] = [];
    for (const id of l.facts) {
      const f = facts.get(id);
      if (f) chips.push(factChip(f));
    }
    if (l.kind === "demo") chips.push(h("span", { class: "chip" }, t("me.badge.demo")));
    if (l.kind === "unknown") chips.push(h("span", { class: "chip warn" }, tr("p3.kind.unknown")));
    return h(
      "li",
      { class: "stack", "data-line": l.key, "data-kind": l.kind },
      h("span", {}, l.text),
      chips.length ? h("span", { class: "chips" }, chips) : null,
      l.record ? recordChip(l.record) : null,
    );
  }

  function answerCard(a: CoverAnswer) {
    return h(
      "article",
      { class: "card stack", "data-answer": a.id },
      h("h3", {}, a.title),
      h("ul", { class: "me-lines" }, a.lines.map(lineItem)),
      h("p", { class: "small muted" }, a.closing.join(" ")),
    );
  }

  function checklistCard(items: readonly ChecklistItem[]) {
    return h(
      "article",
      { class: "card stack", "data-answer": "checklist" },
      h("h3", {}, icon("clipboard"), " ", tr("p3.checklist.title")),
      h(
        "ul",
        { class: "me-lines" },
        items.map((c) =>
          h(
            "li",
            { class: "stack", "data-check": c.id, "data-status": c.status },
            h(
              "span",
              {},
              icon(c.status === "have" ? "checkCircle" : c.status === "missing" ? "x" : "info"),
              " ",
              h("strong", {}, c.label),
              " · ",
              c.statusText,
            ),
            c.detail ? h("span", { class: "small muted" }, c.detail) : null,
            c.record ? recordChip(c.record) : null,
          ),
        ),
      ),
    );
  }

  function draftCard(d: DraftRequest) {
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
    return h(
      "details",
      { class: "card", "data-answer": "draft" },
      h("summary", {}, icon("file"), " ", tr("p3.draft.title")),
      h(
        "div",
        { class: "stack" },
        h("p", { class: "small muted" }, tr("p3.draft.note")),
        h(
          "div",
          { class: "stack", lang: "en" },
          h("h3", {}, d.title),
          h("p", {}, d.to),
          h(
            "ul",
            { class: "me-lines" },
            d.lines.map((l) =>
              h(
                "li",
                { class: "stack" },
                h("span", {}, h("strong", {}, l.label), ": ", l.text),
                l.source ? h("span", { class: "small muted" }, l.source) : null,
              ),
            ),
          ),
          h("p", {}, d.request),
          h("p", { class: "small muted" }, d.footer),
        ),
        h(
          "div",
          { class: "row" },
          h(
            "button",
            { class: "btn", type: "button", onclick: print },
            icon("printer"),
            tr("p3.draft.print"),
          ),
          h(
            "button",
            { class: "btn", type: "button", onclick: copy },
            icon("clipboard"),
            tr("p3.draft.copy"),
          ),
        ),
      ),
    );
  }

  function capsCard(caps: NonNullable<CoverResult["caps"]>) {
    return h(
      "details",
      { class: "card", "data-answer": "caps" },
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

  function sourcesCard(list: readonly FactOut[]) {
    return h(
      "details",
      { class: "card", "data-answer": "sources" },
      h("summary", {}, tr("p3.sources.title", { n: list.length })),
      h(
        "ul",
        { class: "me-lines" },
        list.map((f) =>
          h(
            "li",
            { class: "stack", "data-fact": f.id },
            h("span", { lang: "en" }, f.text),
            h("span", { class: "chips" }, factChip(f)),
          ),
        ),
      ),
    );
  }

  return [
    ...res.answers.map((a) => answerCard(a)),
    res.eligibility ? answerCard(res.eligibility) : null,
    res.checklist.length ? checklistCard(res.checklist) : null,
    res.draft ? draftCard(res.draft) : null,
    res.caps ? capsCard(res.caps) : null,
    h(
      "p",
      { class: "card", role: "note" },
      icon("info"),
      " ",
      h("strong", {}, res.closing[0] ?? ""),
      " ",
      res.closing.slice(1).join(" "),
    ),
    sourcesCard(res.facts),
    h("p", { class: "small muted" }, tr("p3.legend")),
  ];
}
