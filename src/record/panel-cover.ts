import { h, icon, replace } from "../lib/dom.ts";
import type { PanelCtx } from "./panel-ctx.ts";

/**
 * "Is it covered here": whether PM-JAY may cover the procedure at this hospital, indicative and sourced,
 * handed to the Arogya Mitra desk (C21). Owned by CH-13; a "Coming soon" placeholder until then (CH-09
 * scaffold).
 */
export async function renderCover(host: HTMLElement, ctx: PanelCtx): Promise<void> {
  replace(
    host,
    h(
      "section",
      { class: "card stack", "aria-labelledby": "panel-cover", "data-access": ctx.accessId },
      h("h2", { id: "panel-cover" }, icon("shield"), " Is it covered here?"),
      h("p", { class: "muted" }, "Coming soon."),
    ),
  );
}
