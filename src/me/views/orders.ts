import { h, icon, replace } from "../../lib/dom.ts";
import { fmtDate, fmtTime } from "../../lib/format.ts";
import type { PatientOrder } from "../../../shared/schemas/orders.ts";
import type { Vars } from "../../../shared/i18n/t.ts";
import type { ViewCtx } from "../ctx.ts";

/**
 * `#/orders` (CH-18): the prescriptions she sent to a pharmacy and where each one stands. A medicine the
 * pharmacy does not have is shown with "ask your doctor": nothing is ever swapped for her.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const p1 = (key: string, vars?: Vars) => ctx.t(`p1.${key}`, vars);
  const pid = encodeURIComponent(ctx.patient.patientId);
  const { orders } = await ctx.api<{ orders: PatientOrder[] }>("GET", `/me/patients/${pid}/orders`);
  replace(
    ctx.el,
    h("h1", {}, icon("pill"), " ", p1("orders.title")),
    h("p", { class: "muted" }, p1("orders.intro")),
    orders.length
      ? orders.map((o) =>
          h(
            "article",
            { class: "card stack", "data-id": o.id },
            h(
              "div",
              { class: "row between" },
              h("h3", {}, o.pharmacyName),
              h("span", { class: "chip info" }, p1(`orders.s.${o.status}`)),
            ),
            // In her language, as her other screens write dates (BUG-181).
            h(
              "p",
              { class: "small muted" },
              `${fmtDate(o.createdAt, ctx.lang)} · ${fmtTime(o.createdAt, ctx.lang)}`,
            ),
            o.missingNames.length
              ? h(
                  "p",
                  { class: "chip warn" },
                  icon("alert"),
                  p1("orders.missing", { names: o.missingNames.join(", ") }),
                )
              : null,
            o.note ? h("p", {}, o.note) : null,
          ),
        )
      : h("p", { class: "card" }, p1("orders.empty")),
  );
}
