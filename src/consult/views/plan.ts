import { h, icon, replace } from "../../lib/dom.ts";
import { amountText } from "../../../shared/clinical/readback.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { delBtn, draftClass, tag } from "./parts.ts";

/** The Plan step: tests, nursing orders, advice, follow-up and referral (medicines go to Prescription). */
export function renderPlan(el: HTMLElement, s: State, hd: Handlers): void {
  const p = s.note.plan;
  const list = <T extends { id: string; provenance: string }>(
    title: string,
    ic: Parameters<typeof icon>[0],
    items: T[],
    label: (x: T) => string,
    section: string,
    empty: string,
  ) =>
    h(
      "section",
      { class: "plan-sec" },
      h("h3", {}, icon(ic), title, items.length ? h("span", { class: "count" }, items.length) : null),
      items.length
        ? h(
            "ul",
            { class: "bullets" },
            items.map((x) =>
              h(
                "li",
                {
                  class: `${draftClass(s, x.provenance)} ${s.ui.highlight.has(x.id) ? "new-item" : ""}`,
                },
                label(x),
                " ",
                tag(s, x.provenance),
                s.locked ? null : delBtn(label(x), () => hd.deleteItem(section, x.id)),
              ),
            ),
          )
        : h("p", { class: "faint small" }, empty),
    );
  replace(
    el,
    p.rx.length
      ? h(
          "p",
          { class: "rx-note" },
          icon("pill"),
          ` ${p.rx.length} medicine(s) filed in the Prescription tab. `,
          h(
            "button",
            { class: "linklike", type: "button", onclick: () => hd.goto("review") },
            "Open Prescription",
          ),
        )
      : null,
    h(
      "div",
      { class: "plan-grid" },
      list(
        "Investigations",
        "flask",
        p.investigations,
        (x) =>
          `${x.name}${x.urgency === "urgent" ? " — URGENT" : ""}${x.specifics ? ` (${x.specifics})` : ""}`,
        "investigations",
        "Say e.g. “Get CBC and chest X-ray”.",
      ),
      list(
        "Nursing orders",
        "syringe",
        p.nursing,
        (x) => x.details,
        "nursing",
        "Say e.g. “Give injection diclofenac 75 IM stat”.",
      ),
      list(
        "Advice",
        "info",
        p.advice,
        (x) => x.text,
        "advice",
        "Say e.g. “Warm saline gargles, plenty of fluids”.",
      ),
      h(
        "section",
        { class: "plan-sec" },
        h("h3", {}, icon("calendar"), "Follow-up & referral"),
        p.followUp
          ? h(
              "ul",
              { class: "bullets" },
              h(
                "li",
                { class: draftClass(s, p.followUp.provenance) },
                p.followUp.afterValue != null
                  ? `Review after ${amountText(p.followUp.afterValue, p.followUp.afterUnit)}`
                  : "Review",
                p.followUp.condition ? ` · ${p.followUp.condition}` : "",
                " ",
                s.locked ? null : delBtn("follow-up", () => hd.deleteItem("followUp", p.followUp!.id)),
              ),
            )
          : h("p", { class: "faint small" }, "Say e.g. “Review after 5 days”."),
        p.referral
          ? h(
              "p",
              {},
              `Refer to ${p.referral.to}${p.referral.reason ? ` — ${p.referral.reason}` : ""}`,
              " ",
              s.locked ? null : delBtn("referral", () => hd.deleteItem("referral", p.referral!.id)),
            )
          : null,
      ),
    ),
  );
}
