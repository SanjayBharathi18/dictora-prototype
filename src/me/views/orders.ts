import { h, icon, replace } from "../../lib/dom.ts";
import { fmtDate, fmtTime } from "../../lib/format.ts";
import { routeHref } from "../router.ts";
import type { OrderStatus, PatientOrder } from "../../../shared/schemas/orders.ts";
import type { Vars } from "../../../shared/i18n/t.ts";
import type { ViewCtx } from "../ctx.ts";

/** The road an order travels, as she sees it. Collected is past its end; declined leaves it. */
const STEPS = ["new", "accepted", "ready"] as const satisfies readonly OrderStatus[];

/**
 * `#/orders`: the prescriptions she sent to a pharmacy. Each is a card in the dose card's shape: the
 * time sent, the pharmacy, the date, then where it stands (sent, accepted, ready to collect) as a
 * course bar and one line saying what happens next. A medicine the pharmacy does not have says
 * "ask your doctor": nothing is ever swapped for her. No order yet, or a declined one: one way to find a
 * pharmacy.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const p1 = (key: string, vars?: Vars) => ctx.t(`p1.${key}`, vars);
  const pid = encodeURIComponent(ctx.patient.patientId);
  const { orders } = await ctx.api<{ orders: PatientOrder[] }>("GET", `/me/patients/${pid}/orders`);

  /**
   * Where it stands: the status in words, then a course bar in three stretches (sent, accepted,
   * ready to collect), done up to where the order is and the next stretch on its way. The stretches carry
   * their names for a screen reader; on screen one word says it, so a long Tamil word never breaks.
   */
  const course = (status: OrderStatus) => {
    const at = status === "collected" ? STEPS.length - 1 : STEPS.findIndex((s) => s === status);
    return h(
      "div",
      { class: "ord-course" },
      h(
        "p",
        { class: "ord-state" },
        status === "declined"
          ? icon("alert")
          : status === "ready" || status === "collected"
            ? icon("check")
            : null,
        h("b", {}, p1(`orders.s.${status}`)),
      ),
      status === "declined"
        ? null
        : h(
            "ol",
            { class: "ord-bar" },
            STEPS.map((s, i) =>
              h(
                "li",
                {
                  class: i <= at ? "done" : i === at + 1 ? "now" : "next",
                  "aria-current": i === at ? "step" : null,
                },
                h("span", { class: "visually-hidden" }, p1(`orders.s.${s}`)),
              ),
            ),
          ),
    );
  };

  const card = (o: PatientOrder, i: number) =>
    h(
      "article",
      {
        class: "sv-card ord-card enter",
        "data-id": o.id,
        "data-status": o.status,
        style: `--d:${Math.min(i, 4) * 60}`,
      },
      h(
        "div",
        { class: "sv-row1" },
        h("span", { class: "sv-tm mono" }, fmtTime(o.createdAt, ctx.lang)),
        h(
          "div",
          { class: "sv-who" },
          h("h2", { class: "sv-nm" }, o.pharmacyName),
          // In her language, as her other screens write dates.
          h("p", { class: "sv-how" }, fmtDate(o.createdAt, ctx.lang)),
        ),
      ),
      course(o.status),
      h("p", { class: "ord-next" }, p1(`orders.next.${o.status}`)),
      o.missingNames.length
        ? h(
            "p",
            { class: "ord-missing" },
            icon("alert"),
            h("span", {}, p1("orders.missing", { names: o.missingNames.join(", ") })),
          )
        : null,
      // The pharmacy's own words, quoted as it wrote them.
      o.note ? h("blockquote", { class: "ord-note" }, icon("store"), h("span", {}, o.note)) : null,
      o.status === "declined"
        ? h("a", { class: "btn sm ord-find", href: routeHref("nearby") }, icon("mapPin"), p1("orders.find"))
        : null,
    );

  replace(
    ctx.el,
    h(
      "div",
      { class: "sv ord" },
      h("header", { class: "sv-head" }, h("h1", {}, p1("orders.title"))),
      orders.length
        ? h("div", { class: "ord-list" }, orders.map(card))
        : h(
            "div",
            { class: "sv-blank enter" },
            h("span", { class: "sv-blank-ri" }, icon("pharmacy")),
            h("p", {}, p1("orders.empty")),
            h("a", { class: "btn primary lg", href: routeHref("nearby") }, icon("mapPin"), p1("orders.find")),
          ),
    ),
  );
}
