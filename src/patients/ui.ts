import { h, icon, type IconName } from "../lib/dom.ts";
import type { Patient, Visit } from "../../shared/schemas/api.ts";

/** Small pieces the patients screens share: breadcrumbs, the patient's tile and facts, tabs, label-and-value rows. */

/** The queue's words for age, sex and language ("72, woman, Tamil"), so a patient reads the same on every screen. */
export { facts } from "../home/queue-model.ts";

export function crumbs(...parts: ([string, string] | string)[]): HTMLElement {
  return h(
    "nav",
    { class: "crumbs", "aria-label": "Breadcrumb" },
    h(
      "ol",
      {},
      parts.map((p) =>
        h(
          "li",
          {},
          typeof p === "string" ? h("span", { "aria-current": "page" }, p) : h("a", { href: p[1] }, p[0]),
        ),
      ),
    ),
  );
}

/** "MS" for Meenakshi Sundaram. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (
    (words[0]?.charAt(0) ?? "") + (words.length > 1 ? (words.at(-1)?.charAt(0) ?? "") : "")
  ).toUpperCase();
}

/** The patient's round tile with her initials; `live` is the navy one at the top of her own page. */
export function avatar(name: string, live = false): HTMLElement {
  return h("span", { class: live ? "pav live" : "pav", "aria-hidden": "true" }, initials(name));
}

/** A phone number grouped as it is read out: 90000 00021. */
export function groupPhone(phone: string): string {
  return /^\d{10}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}

/** A visit's state in the doctor's words, and the chip class that colours it (docs/design.md). */
export const STATUS: Record<Visit["status"], { label: string; chip: string }> = {
  waiting: { label: "Waiting", chip: "waiting" },
  in_consultation: { label: "In consultation", chip: "in_consultation" },
  done: { label: "Confirmed", chip: "verified" },
  no_show: { label: "Did not come", chip: "no_show" },
};

/** The allergy flag, or "No known allergies": a doctor needs to see either. */
export function allergyChip(p: Pick<Patient, "allergies">): HTMLElement {
  return p.allergies.length
    ? h("span", { class: "chip danger" }, icon("alert"), `Allergy: ${p.allergies.join(", ")}`)
    : h("span", { class: "chip" }, "No known allergies");
}

export type Tab = { id: string; label: string; icon: IconName };

/**
 * Tabs that switch a panel without leaving the page: the consult's step bar, whose white highlight slides to the
 * chosen tab. Arrow keys, Home and End move between tabs (only the chosen one is a Tab stop). `render` returns the
 * panel for a tab id; `onShow` hears each change (the page puts it in the address).
 */
export function tabs(
  list: Tab[],
  start: string,
  render: (id: string) => Node,
  onShow?: (id: string) => void,
): HTMLElement {
  const panel = h("div", { class: "tab-panel", role: "tabpanel", id: "tab-panel", tabindex: "0" });
  const bar = h("div", { class: "steps", role: "tablist", "aria-label": "Session" });
  bar.style.setProperty("--n", String(list.length));
  const buttons = list.map((t) =>
    h(
      "button",
      { type: "button", role: "tab", id: `tab-${t.id}`, "aria-controls": "tab-panel", "data-tab": t.id },
      icon(t.icon),
      t.label,
    ),
  );
  let current = "";
  /** A click fades the new panel in; the first draw and the arrow keys change it at once. */
  const show = (id: string, how: "first" | "click" | "key") => {
    if (id === current) return;
    current = id;
    buttons.forEach((b, i) => {
      const on = b.dataset["tab"] === id;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (!on) return;
      bar.style.setProperty("--i", String(i));
      panel.setAttribute("aria-labelledby", b.id);
      if (how === "key") b.focus();
    });
    const content = render(id);
    if (how === "click" && content instanceof HTMLElement) content.classList.add("enter");
    panel.replaceChildren(content);
    onShow?.(id);
  };
  bar.append(h("span", { class: "hl", "aria-hidden": "true" }), ...buttons);
  bar.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button[data-tab]");
    if (b) show(b.dataset["tab"]!, "click");
  });
  bar.addEventListener("keydown", (e) => {
    const i = buttons.findIndex((b) => b.dataset["tab"] === current);
    const to =
      e.key === "ArrowRight"
        ? (i + 1) % buttons.length
        : e.key === "ArrowLeft"
          ? (i - 1 + buttons.length) % buttons.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? buttons.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    show(buttons[to]!.dataset["tab"]!, "key");
  });
  show(list.some((t) => t.id === start) ? start : (list[0]?.id ?? start), "first");
  return h("div", { class: "tabs-wrap" }, bar, panel);
}

/** Label-and-value rows; a row with no value is left out. */
export function kvList(rows: [string, string | Node | null | undefined][]): HTMLElement {
  return h(
    "dl",
    { class: "kv" },
    rows.filter(([, v]) => v).map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v as string | Node))),
  );
}
