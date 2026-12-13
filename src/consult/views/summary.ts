import { h, icon, replace } from "../../lib/dom.ts";
import { joinItems } from "../../lib/format.ts";
import { amountText } from "../../../shared/clinical/readback.ts";
import type { Stage } from "../stages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { vitalsParts } from "./vitals.ts";

/** The whole note on one screen, under the prescription, each part with a way back to its step. */
export function renderSummary(el: HTMLElement, s: State, hd: Handlers): void {
  const n = s.note;
  const vit = vitalsParts(n.findings.vitals);
  const none = (what: string) => h("p", { class: "faint" }, `No ${what} recorded.`);
  const sec = (title: string, stage: Stage, body: (HTMLElement | null)[]) =>
    h(
      "section",
      { class: "review-sec" },
      h(
        "header",
        {},
        h("h3", {}, title),
        s.locked
          ? null
          : h(
              "button",
              {
                class: "btn sm ghost",
                type: "button",
                "aria-label": `Edit ${title.toLowerCase()}`,
                onclick: () => hd.goto(stage),
              },
              icon("pencil"),
              "Edit",
            ),
      ),
      ...body,
    );
  const fu = n.plan.followUp;
  const plan = [
    n.plan.investigations.length ? `Tests: ${joinItems(n.plan.investigations.map((i) => i.name))}` : "",
    n.plan.nursing.length ? `Nursing: ${joinItems(n.plan.nursing.map((i) => i.details))}` : "",
    n.plan.advice.length ? `Advice: ${joinItems(n.plan.advice.map((i) => i.text))}` : "",
    fu
      ? `Follow-up: ${fu.afterValue != null ? `review after ${amountText(fu.afterValue, fu.afterUnit)}` : "review"}${fu.condition ? `, ${fu.condition}` : ""}`
      : "",
  ].filter(Boolean);
  replace(
    el,
    sec("History", "talk", [
      n.chiefComplaint ? h("p", {}, h("strong", {}, n.chiefComplaint)) : null,
      n.qa.length
        ? h(
            "ul",
            { class: "plain qa-compact" },
            n.qa.map((q) => h("li", {}, h("b", {}, "Q "), q.question, " ", h("b", {}, "A "), q.answer)),
          )
        : n.chiefComplaint
          ? null
          : none("history"),
    ]),
    sec("Examination", "diagnose", [
      vit.length ? h("p", { class: "mono small" }, vit.join(", ")) : null,
      n.findings.exam.length ? h("p", {}, joinItems(n.findings.exam.map((e) => e.finding))) : null,
      vit.length || n.findings.exam.length ? null : none("findings"),
    ]),
    sec("Diagnosis", "diagnose", [
      n.diagnosis.length
        ? h(
            "p",
            {},
            joinItems(
              n.diagnosis.map((d) =>
                d.kind === "rule_out" ? `R/O ${d.text}` : d.kind === "differential" ? `DD ${d.text}` : d.text,
              ),
            ),
          )
        : none("diagnosis"),
    ]),
    sec("Plan", "plan", plan.length ? plan.map((t) => h("p", {}, t)) : [none("plan")]),
  );
}
