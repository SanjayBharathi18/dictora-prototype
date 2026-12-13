import { h, icon, type IconName } from "./dom.ts";

/** True when the user asked for less motion: then nothing slides, rolls or flips. */
export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A time from tokens.css in milliseconds, however the build wrote it: the CSS minifier turns "320ms" into ".32s".
 * `fallback` when the token is not set.
 */
export function cssMs(name: string, fallback: number): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(value);
  if (Number.isNaN(n)) return fallback;
  return value.endsWith("ms") ? n : value.endsWith("s") ? n * 1000 : n;
}

/**
 * A main action that opens another page or step (docs/design.md): a lit pill whose arrow grows in from the right
 * on hover, without changing the outer width. A link when `href` is given, else a button.
 */
export function cta(
  label: string,
  opts: { href?: string; icon?: IconName; onclick?: (e: Event) => void; id?: string; class?: string } = {},
): HTMLAnchorElement | HTMLButtonElement {
  const inner = [
    h("span", { class: "lbl" }, label),
    h("span", { class: "arr", "aria-hidden": "true" }, icon(opts.icon ?? "right")),
  ];
  const cls = `btn primary cta ${opts.class ?? ""}`.trim();
  const attrs = { class: cls, id: opts.id, onclick: opts.onclick };
  return opts.href
    ? h("a", { ...attrs, href: opts.href }, ...inner)
    : h("button", { ...attrs, type: "button" }, ...inner);
}

/**
 * Hold to confirm (docs/design.md): the doctor holds the button for --hold-ms (0.9 s) while green fills it from the
 * left; letting go early runs the fill back. Enter or Space confirm at once, as a deliberate key press already is.
 * `blocked()` returns why confirming is not allowed yet; then the button shakes and `onBlocked` says why.
 */
export function holdButton(opts: {
  label: string;
  doneLabel?: string;
  icon?: IconName;
  onConfirm: () => void;
  blocked?: () => string | null;
  onBlocked?: (reason: string) => void;
  id?: string;
}): HTMLButtonElement {
  // The build writes the token as ".9s": read as a bare number that was 0.9 ms, so a press confirmed.
  const ms = () => Math.max(cssMs("--hold-ms", 900), 900);
  const face = () => [opts.icon ? icon(opts.icon) : null, h("span", {}, opts.label)];
  const btn = h(
    "button",
    { class: "btn primary lg hold", type: "button", id: opts.id, title: "Press and hold to confirm" },
    ...face(),
    h(
      "span",
      { class: "fill", "aria-hidden": "true" },
      icon("check"),
      h("span", {}, opts.doneLabel ?? opts.label),
    ),
  );
  let timer = 0;
  const reject = (reason: string) => {
    btn.classList.remove("shake");
    void btn.offsetWidth; // restart the animation
    btn.classList.add("shake");
    opts.onBlocked?.(reason);
  };
  const cancel = () => {
    clearTimeout(timer);
    btn.classList.remove("holding");
  };
  btn.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const why = opts.blocked?.() ?? null;
    if (why) return reject(why);
    btn.setPointerCapture(e.pointerId);
    btn.classList.add("holding");
    navigator.vibrate?.(8);
    timer = window.setTimeout(() => {
      btn.classList.remove("holding");
      navigator.vibrate?.([12, 40, 12]);
      opts.onConfirm();
    }, ms());
  });
  btn.addEventListener("pointerup", cancel);
  btn.addEventListener("pointercancel", cancel);
  btn.addEventListener("lostpointercapture", cancel);
  btn.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (e.repeat) return;
    const why = opts.blocked?.() ?? null;
    if (why) return reject(why);
    opts.onConfirm();
  });
  // A click with no pointer (assistive tech) confirms like a key press.
  btn.addEventListener("click", (e) => {
    if (e.detail !== 0) return;
    const why = opts.blocked?.() ?? null;
    if (why) return reject(why);
    opts.onConfirm();
  });
  return btn;
}

/**
 * Shows `value` in `el` with each digit rolling to its new place (a number that changes, such as the queue count).
 * The text stays readable to screen readers through aria-label.
 */
export function rollNumber(el: HTMLElement, value: number | string): void {
  const text = String(value);
  // A screen reader reads the hidden copy: aria-label on a plain span is not announced (doctor-desk report).
  const said = el.querySelector<HTMLElement>(":scope > .visually-hidden");
  if (said) said.textContent = text;
  const old = el.querySelectorAll<HTMLElement>(".roll > span");
  if (reducedMotion() || old.length !== text.length || !said) {
    el.replaceChildren(
      h("span", { class: "visually-hidden" }, text),
      ...[...text].map((ch) => {
        if (!/\d/.test(ch)) return h("span", { "aria-hidden": "true" }, ch);
        const col = h("span", {}, ...Array.from({ length: 10 }, (_, d) => h("i", {}, String(d))));
        col.style.transform = `translateY(-${Number(ch) * 10}%)`;
        return h("span", { class: "roll", "aria-hidden": "true" }, col);
      }),
    );
    return;
  }
  [...text].forEach((ch, i) => {
    const col = old[i];
    if (col && /\d/.test(ch)) col.style.transform = `translateY(-${Number(ch) * 10}%)`;
  });
}

/**
 * FLIP: measure `items`, run `mutate` (which moves them in the DOM), then slide each from where it was to where it
 * is. Used when the queue reorders, so a row is seen moving rather than jumping.
 */
export function flip(items: HTMLElement[], mutate: () => void): void {
  if (reducedMotion()) return mutate();
  const before = new Map(items.map((el) => [el, el.getBoundingClientRect()]));
  mutate();
  for (const [el, r] of before) {
    if (!el.isConnected) continue;
    const now = el.getBoundingClientRect();
    const dx = r.left - now.left;
    const dy = r.top - now.top;
    if (!dx && !dy) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
      duration: 420,
      easing: "cubic-bezier(0.77, 0, 0.175, 1)",
    });
  }
}

/**
 * Runs `update` inside a View Transition when the browser has them and motion is welcome, so a screen change inside
 * one page crossfades instead of jumping. `kind` names the transition for the CSS (data-vt on <html>).
 */
export function withTransition(update: () => void, kind = "fade"): void {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };
  if (!doc.startViewTransition || reducedMotion()) return update();
  document.documentElement.dataset["vt"] = kind;
  const t = doc.startViewTransition(update);
  void t.ready.catch(() => undefined); // a transition the next one interrupts is not an error
  void (t as { updateCallbackDone?: Promise<void> }).updateCallbackDone?.catch(() => undefined);
  void t.finished.finally(() => delete document.documentElement.dataset["vt"]).catch(() => undefined);
}

/**
 * Words that arrive one by one (styled by `.reveal .wd`): the n-th word waits
 * (start + n) × gap ms. Put the result inside an element with the class `reveal`.
 */
export function words(text: string, start = 0, gap = 55): (HTMLElement | string)[] {
  return text.split(" ").flatMap((w, i) => {
    const wd = h("span", { class: "wd" }, w);
    wd.style.setProperty("--d", String((start + i) * gap));
    return i ? [" ", wd] : [wd];
  });
}
