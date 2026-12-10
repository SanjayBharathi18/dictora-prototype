import { h, icon, replace } from "../lib/dom.ts";
import type { PanelCtx } from "./panel-ctx.ts";

/**
 * "Patients like this one" on the shared record: de-identified, consented outcomes of similar patients
 * (C20). Owned by CH-15; a "Coming soon" placeholder until then (CH-09 scaffold).
 */
export async function renderSimilar(host: HTMLElement, ctx: PanelCtx): Promise<void> {
  replace(
    host,
    h(
      "section",
      { class: "card stack", "aria-labelledby": "panel-similar", "data-access": ctx.accessId },
      h("h2", { id: "panel-similar" }, icon("users"), " Patients like this one"),
      h("p", { class: "muted" }, "Coming soon."),
    ),
  );
}
