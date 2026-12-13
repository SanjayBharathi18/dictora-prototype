import { h, icon } from "../lib/dom.ts";

export type LangOption = { value: string; label: string };

/** The one menu open at a time, and how to shut it. */
let shut: (() => void) | null = null;

/**
 * A language menu: a pill with the chosen language that opens a short list of
 * choices, the chosen one ticked. It opens on a tap or a key, opens upward when there is no room below, and works
 * from the keyboard (arrows, Home, End; Esc or Tab shuts it and gives focus back to the pill). A tap outside shuts
 * it too. `label` names the pill for screen readers ("App language: English").
 */
export function langMenu(o: {
  id: string;
  label: string;
  value: string;
  options: readonly LangOption[];
  onPick: (value: string) => void;
}): HTMLElement {
  const chosen = () => o.options.find((x) => x.value === o.value) ?? o.options[0];
  const btn = h(
    "button",
    {
      id: o.id,
      class: "me-menu-btn",
      type: "button",
      "aria-haspopup": "menu",
      "aria-expanded": "false",
      "aria-label": `${o.label}: ${chosen()?.label ?? ""}`,
    },
    icon("languages"),
    h("span", {}, chosen()?.label ?? ""),
    icon("expand"),
  );
  const wrap = h("div", { class: "me-menu-wrap" }, btn);

  const open = () => {
    shut?.();
    const items = o.options.map((x) =>
      h(
        "button",
        {
          type: "button",
          role: "menuitemradio",
          "aria-checked": String(x.value === o.value),
          tabindex: -1,
          lang: x.value ? x.value.slice(0, 2) : null,
          onclick: () => {
            close();
            btn.focus({ preventScroll: true });
            if (x.value !== o.value) o.onPick(x.value);
          },
        },
        h("span", {}, x.label),
        x.value === o.value ? icon("check") : null,
      ),
    );
    const menu = h("div", { class: "me-menu", role: "menu", "aria-labelledby": o.id }, items);
    wrap.append(menu);
    btn.setAttribute("aria-expanded", "true");
    // Upward when the list would run past the bottom of the phone screen (or the window).
    const edge = btn.closest(".phone-screen")?.getBoundingClientRect().bottom ?? window.innerHeight;
    if (btn.getBoundingClientRect().bottom + menu.offsetHeight + 12 > Math.min(edge, window.innerHeight))
      menu.classList.add("up");
    (items.find((i) => i.getAttribute("aria-checked") === "true") ?? items[0])?.focus({
      preventScroll: true,
    });
    menu.addEventListener("keydown", (e) => {
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      const to = (n: number) => items[(n + items.length) % items.length]?.focus();
      if (e.key === "ArrowDown") to(i + 1);
      else if (e.key === "ArrowUp") to(i - 1);
      else if (e.key === "Home") to(0);
      else if (e.key === "End") to(items.length - 1);
      else if (e.key === "Escape" || e.key === "Tab") {
        close();
        btn.focus({ preventScroll: true });
      } else return;
      e.preventDefault();
    });
    const outside = (e: Event) => {
      if (!wrap.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", outside, true);
    function close() {
      menu.remove();
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", outside, true);
      if (shut === close) shut = null;
    }
    shut = close;
  };

  btn.addEventListener("click", () => (btn.getAttribute("aria-expanded") === "true" ? shut?.() : open()));
  btn.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (btn.getAttribute("aria-expanded") !== "true") open();
  });
  return wrap;
}
