import { h, type IconName, icon } from "../lib/dom.ts";

/** Small pieces the patients screens share: breadcrumbs, a heading row, tabs, label-and-value rows. */

export function crumbs(...parts: ([string, string] | string)[]): HTMLElement {
  return h(
    "nav",
    { class: "crumbs", "aria-label": "Breadcrumb" },
    parts.flatMap((p, i) => {
      const node =
        typeof p === "string" ? h("span", { "aria-current": "page" }, p) : h("a", { href: p[1] }, p[0]);
      return i === parts.length - 1
        ? [node]
        : [node, h("span", { class: "sep", "aria-hidden": "true" }, "›")];
    }),
  );
}

export function pageHead(title: string, sub: string | null, ...actions: (Node | null)[]): HTMLElement {
  return h(
    "div",
    { class: "row between flow-head" },
    h("div", {}, h("h1", {}, title), sub ? h("p", { class: "muted" }, sub) : null),
    h("div", { class: "row" }, actions),
  );
}

export function linkBtn(href: string, label: string, ic?: IconName, cls = "btn"): HTMLAnchorElement {
  return h("a", { class: cls, href }, ic ? icon(ic) : null, label);
}

export type Tab = { id: string; label: string };

/** Tabs that switch a panel without leaving the page. `render` returns the panel for a tab id. */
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
  show(list.some((t) => t.id === start) ? start : (list[0]?.id ?? start));
  return h("div", { class: "stack" }, bar, panel);
}

export function infoList(rows: [string, string | null | undefined][]): HTMLElement {
  return h(
    "dl",
    { class: "info" },
    rows
      .filter(([, v]) => v)
      .map(([k, v]) => h("div", { class: "info-row" }, h("dt", {}, k), h("dd", {}, v))),
  );
}
