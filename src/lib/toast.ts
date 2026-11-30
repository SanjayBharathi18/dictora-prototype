import { h } from "./dom.ts";

let host: HTMLElement | null = null;

function container(): HTMLElement {
  if (!host) {
    host = h("div", { class: "toasts", role: "status", "aria-live": "polite", popover: "manual" });
    document.body.append(host);
  }
  try {
    if (host.matches(":popover-open")) host.hidePopover();
    host.showPopover();
  } catch {
    /* popover unsupported */
  }
  return host;
}

export function toast(
  message: string,
  opts: { tone?: "info" | "warn" | "danger"; action?: { label: string; run: () => void }; ms?: number } = {},
): void {
  const el = h("div", { class: `toast ${opts.tone ?? ""}` }, message);
  if (opts.action) {
    const a = opts.action;
    el.append(
      h(
        "button",
        {
          class: "btn",
          type: "button",
          onclick: () => {
            a.run();
            el.remove();
          },
        },
        a.label,
      ),
    );
  }
  const c = container();
  while (c.children.length >= 2) c.firstElementChild?.remove();
  c.append(el);
  setTimeout(() => el.remove(), opts.ms ?? (opts.action ? 8000 : 4000));
}
