import { h, icon, type IconName } from "../lib/dom.ts";
import type { Vars } from "../../shared/i18n/t.ts";
import { routeHref } from "./router.ts";

type T = (key: string, vars?: Vars) => string;

/** The screens the tab bar opens. They are the app's top level: no Back, and the bar stays under them. */
export const TAB_VIEWS: ReadonlySet<string> = new Set(["home", "record", "nearby"]);

type Tab = { view: string; key: string; icon: IconName };

const chev = () => {
  const c = icon("chevron");
  c.classList.add("chev");
  return c;
};

/** Today and her record on the left of the mic, Nearby on its right, then More. */
const LEFT: readonly Tab[] = [
  { view: "home", key: "me.tab.today", icon: "house" },
  { view: "record", key: "me.tab.record", icon: "folder" },
];
const RIGHT: readonly Tab[] = [{ view: "nearby", key: "me.tab.nearby", icon: "mapPin" }];

/** What More holds: only what the bar does not already open (Ask is the mic, Nearby has its tab). */
const MORE: readonly Tab[] = [
  { view: "share", key: "me.tile.share", icon: "qr" },
  { view: "cover", key: "me.tile.cover", icon: "cover" },
  { view: "family", key: "me.tile.family", icon: "family" },
  { view: "orders", key: "me.tile.orders", icon: "pharmacy" },
  { view: "settings", key: "me.tile.settings", icon: "settings" },
];

/**
 * The tab bar at the foot of the top-level screens: Today and Record;
 * the lime mic in the middle, raised, which opens Ask; Nearby; and More, a sheet with the rest (Share with a doctor,
 * Insurance, Family, My orders, Settings).
 * The open screen's tab is marked `aria-current` and its icon bumps. `sheetHost` is where the More sheet is put:
 * inside the scrolling part, so its rows take the app's row look.
 */
export function tabBar(o: { view: string; t: T; sheetHost: HTMLElement }): HTMLElement {
  const { t } = o;
  const tab = (x: Tab) => {
    const on = x.view === o.view;
    return h(
      "a",
      { class: "me-tab", href: routeHref(x.view), "aria-current": on ? "page" : null },
      icon(x.icon, { fill: on }),
      h("span", {}, t(x.key)),
    );
  };
  const more = h(
    "button",
    { class: "me-tab", type: "button", "aria-haspopup": "dialog" },
    icon("more"),
    h("span", {}, t("me.tab.more")),
  );
  more.addEventListener("click", () => moreSheet(o.sheetHost, t));
  return h(
    "nav",
    { class: "me-tabbar", "aria-label": t("me.tab.label") },
    LEFT.map(tab),
    h(
      "a",
      { class: "me-mic", href: routeHref("talk"), "aria-label": t("me.tile.talk"), title: t("me.tile.talk") },
      icon("mic", { fill: true }),
    ),
    RIGHT.map(tab),
    more,
  );
}

/**
 * More: a sheet that rises from the foot of the phone over the bar, with a row for
 * each place the bar does not open. A row closes the sheet as the next screen comes in; Esc, a tap outside or
 * Close shut it (the dialog gives focus back to More).
 */
function moreSheet(host: HTMLElement, t: T): void {
  const close = h(
    "button",
    { class: "icon-btn sv-sheet-x", type: "button", "aria-label": t("me.close"), title: t("me.close") },
    icon("x"),
  );
  const sheet = h(
    "dialog",
    { class: "sheet me-more", "aria-labelledby": "me-more-h" },
    h(
      "div",
      { class: "sv-sheet-in" },
      h("header", { class: "sv-sheet-head" }, h("h2", { id: "me-more-h" }, t("me.tab.more")), close),
      h(
        "nav",
        { class: "rows", "aria-labelledby": "me-more-h" },
        MORE.map((x) =>
          h(
            "a",
            { class: "rowlink", href: routeHref(x.view), onclick: () => sheet.close() },
            h("span", { class: "ri" }, icon(x.icon)),
            h("span", { class: "rt" }, t(x.key)),
            chev(),
          ),
        ),
      ),
    ),
  );
  close.addEventListener("click", () => sheet.close());
  sheet.addEventListener("click", (e) => {
    if (e.target === sheet) sheet.close();
  });
  sheet.addEventListener("close", () => window.setTimeout(() => sheet.remove(), 450));
  host.append(sheet);
  sheet.showModal();
}
