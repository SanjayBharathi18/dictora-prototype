import { h, icon, type IconName } from "../lib/dom.ts";
import type { Medicine, Visit } from "./data.ts";

/** Small shared pieces of markup. Each role's screens use these; none of them knows about a role. */

export const fmtDay = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export const fmtClock = (iso: string): string =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

export function crumbs(...parts: ([string, string] | string)[]): HTMLElement {
  return h(
    "nav",
    { class: "crumbs", "aria-label": "Breadcrumb" },
    parts.flatMap((p, i) => {
      const last = i === parts.length - 1;
      const node =
        typeof p === "string" ? h("span", { "aria-current": "page" }, p) : h("a", { href: p[1] }, p[0]);
      return last ? [node] : [node, h("span", { class: "sep", "aria-hidden": "true" }, "›")];
    }),
  );
}

export function pageHead(title: string, sub?: string, ...actions: (Node | null)[]): HTMLElement {
  return h(
    "div",
    { class: "row between flow-head" },
    h("div", {}, h("h1", {}, title), sub ? h("p", { class: "muted" }, sub) : null),
    h("div", { class: "row" }, actions),
  );
}

export function link(href: string, label: string, ic?: IconName, cls = "btn"): HTMLAnchorElement {
  return h("a", { class: cls, href }, ic ? icon(ic) : null, label);
}

export function button(label: string, onclick: () => void, cls = "btn", ic?: IconName): HTMLButtonElement {
  return h("button", { class: cls, type: "button", onclick }, ic ? icon(ic) : null, label);
}

export type Tab = { id: string; label: string };

/** Tabs that switch a panel without leaving the route. `render` returns the panel for a tab id. */
export function tabs(list: Tab[], start: string, render: (id: string) => Node): HTMLElement {
  const panel = h("div", { class: "tab-panel", role: "tabpanel" });
  const bar = h("div", { class: "seg", role: "tablist" });
  const show = (id: string) => {
    for (const b of bar.querySelectorAll("button"))
      b.setAttribute("aria-selected", String(b.dataset["tab"] === id));
    panel.replaceChildren(render(id));
  };
  for (const t of list)
    bar.append(
      h("button", { type: "button", role: "tab", "data-tab": t.id, onclick: () => show(t.id) }, t.label),
    );
  show(start);
  return h("div", { class: "stack" }, bar, panel);
}

function infoRow(label: string, value: string): HTMLElement {
  return h("div", { class: "info-row" }, h("dt", {}, label), h("dd", {}, value));
}

export function summaryPanel(v: Visit): HTMLElement {
  return h(
    "div",
    { class: "card stack" },
    h("p", { class: "eyebrow" }, "In short"),
    h("p", { class: "lead" }, v.summary),
    h("dl", { class: "info" }, infoRow("Complaint", v.complaint), infoRow("Diagnosis", v.diagnosis)),
  );
}

export function detailPanel(v: Visit): HTMLElement {
  return h(
    "div",
    { class: "card stack" },
    h(
      "dl",
      { class: "info" },
      infoRow("History", v.history),
      infoRow("Vitals", v.vitals),
      infoRow("Examination", v.findings),
      infoRow("Diagnosis", v.diagnosis),
      infoRow("Plan", v.plan),
    ),
  );
}

export function rxTable(rx: Medicine[], extra?: (m: Medicine) => Node | null): HTMLElement {
  return h(
    "div",
    { class: "table-wrap" },
    h(
      "table",
      { class: "data" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { scope: "col" }, "Medicine"),
          h("th", { scope: "col" }, "Form"),
          h("th", { scope: "col" }, "How to take"),
          h("th", { scope: "col", class: "num" }, "Days"),
          extra ? h("th", { scope: "col" }, "") : null,
        ),
      ),
      h(
        "tbody",
        {},
        rx.map((m) =>
          h(
            "tr",
            {},
            h("td", {}, h("strong", {}, `${m.name} ${m.strength}`)),
            h("td", {}, m.form),
            h("td", {}, m.dose),
            h("td", { class: "num" }, m.days),
            extra ? h("td", {}, extra(m)) : null,
          ),
        ),
      ),
    ),
  );
}

export function stat(value: string | number, label: string): HTMLElement {
  return h(
    "div",
    { class: "stat" },
    h("div", { class: "value" }, value),
    h("div", { class: "label" }, label),
  );
}

export const verifiedNote = (): HTMLElement =>
  h("p", { class: "faint small" }, icon("shield"), " Doctor-verified record. AI-assisted transcription.");

export function empty(text: string): HTMLElement {
  return h("p", { class: "empty" }, text);
}
