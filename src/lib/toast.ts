import { h, icon, type IconName } from "./dom.ts";

/**
 * Toasts stack the Sonner way (Emil Kowalski): the newest sits in front and up to two older ones peek out above
 * it, smaller and fainter. Older toasts are inert, so a keyboard user only meets the newest. Hovering the stack
 * holds it open. The host is a manual popover, so a toast shows above an open dialog too.
 */
let host: HTMLElement | null = null;
const MAX = 3;

/** On a page whose screen sits in a phone (the patient's stage), the stack shows inside the phone, above its dock. */
function placeOver(el: HTMLElement): void {
  const screen = document.querySelector<HTMLElement>("[data-toast-host]");
  el.classList.toggle("in-host", Boolean(screen));
  if (!screen) return;
  const r = screen.getBoundingClientRect();
  el.style.left = `${r.left + r.width / 2}px`;
  el.style.bottom = `${Math.max(16, window.innerHeight - r.bottom + 96)}px`;
  el.style.width = `${Math.min(460, r.width - 24)}px`;
}

function container(): HTMLElement {
  if (!host) {
    host = h("div", { class: "toasts", role: "status", "aria-live": "polite", popover: "manual" });
    document.body.append(host);
  }
  placeOver(host);
  try {
    // Re-show, so the stack is the last thing in the top layer (above a dialog opened after it).
    if (host.matches(":popover-open")) host.hidePopover();
    host.showPopover();
  } catch {
    /* popover unsupported: the stack still shows as a fixed element */
  }
  return host;
}

function restack(c: HTMLElement): void {
  const live = [...c.children].filter((el) => !el.classList.contains("out")) as HTMLElement[];
  live.forEach((el, i) => {
    const back = live.length - 1 - i;
    el.style.setProperty("--back", String(back));
    el.inert = back > 0;
  });
}

function dismiss(el: HTMLElement): void {
  if (el.classList.contains("out")) return;
  el.classList.add("out");
  const c = el.parentElement;
  if (c) restack(c);
  setTimeout(() => el.remove(), 200);
}

const TONE_ICON: Record<"info" | "warn" | "danger", IconName> = {
  info: "checkCircle",
  warn: "alert",
  danger: "octagon",
};

export function toast(
  message: string,
  opts: { tone?: "info" | "warn" | "danger"; action?: { label: string; run: () => void }; ms?: number } = {},
): void {
  const tone = opts.tone ?? "info";
  const el = h(
    "div",
    { class: `toast ${tone === "info" ? "" : tone}` },
    icon(TONE_ICON[tone], { fill: true }),
    h("span", { class: "msg" }, message),
  );
  if (opts.action) {
    const a = opts.action;
    el.append(
      h(
        "button",
        {
          class: "btn sm",
          type: "button",
          onclick: () => {
            a.run();
            dismiss(el);
          },
        },
        a.label,
      ),
    );
  }
  const c = container();
  c.append(el);
  const live = [...c.children].filter((x) => !x.classList.contains("out")) as HTMLElement[];
  for (const old of live.slice(0, Math.max(0, live.length - MAX))) dismiss(old);
  restack(c);

  const total = opts.ms ?? (opts.action ? 8000 : 4000);
  let left = total;
  let started = Date.now();
  let timer = window.setTimeout(() => dismiss(el), left);
  el.addEventListener("pointerenter", () => {
    clearTimeout(timer);
    left = Math.max(1500, left - (Date.now() - started));
  });
  el.addEventListener("pointerleave", () => {
    started = Date.now();
    timer = window.setTimeout(() => dismiss(el), left);
  });
}
