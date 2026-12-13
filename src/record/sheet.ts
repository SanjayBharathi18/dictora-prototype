import { h, icon, replace, type IconName } from "../lib/dom.ts";

/**
 * A rare part of her record (similar patients, cover) as one row of a side card that opens a sheet: the row says
 * where it stands in one line, the sheet holds the whole answer. The sheet lives next to its row, so a redraw (a
 * procedure picked) keeps it open and the page going away takes it along.
 */
export function sheetRow(opts: { id: string; icon: IconName; title: string }) {
  const line = h("small", {}, "");
  const body = h("div", { class: "rec-sheet-body" });
  const close = h("button", { class: "icon-btn", type: "button", "aria-label": "Close" }, icon("x"));
  const dialog = h(
    "dialog",
    { class: "rec-sheet", "aria-labelledby": opts.id },
    h(
      "div",
      { class: "dialog-body" },
      h("header", { class: "rec-dialog-head" }, h("h2", { id: opts.id }, opts.title), close),
      body,
    ),
  );
  close.addEventListener("click", () => dialog.close());
  // A click on the backdrop closes it, as Escape does.
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  const row = h(
    "button",
    { type: "button", class: "rec-side-row", "aria-haspopup": "dialog" },
    h("span", { class: "rec-side-icon", "aria-hidden": "true" }, icon(opts.icon)),
    h("span", { class: "rec-side-text" }, h("strong", {}, opts.title), line),
    icon("chevron"),
  );
  row.addEventListener("click", () => dialog.showModal());
  return {
    /** The row and its (closed) sheet, to place in the side card. */
    els: [row, dialog] as const,
    /** Where it stands in one line, and the whole answer in the sheet. */
    set(text: string, ...children: (Node | null)[]): void {
      line.textContent = text;
      replace(body, ...children);
    },
  };
}
