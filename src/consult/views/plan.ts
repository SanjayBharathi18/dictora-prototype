import { h, replace } from "../../lib/dom.ts";
import { amountText } from "../../../shared/clinical/readback.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { item } from "./diagnosis.ts";
import { aiText, arrive, delBtn, kv, nextStep, plural, rowH, stepTag, whereFrom } from "./parts.ts";

type PlanItem = { id: string; provenance: string; sourceText: string };

/** One part of the plan as a list: each item as said, a draft with where it came from, and Remove. */
function list<T extends PlanItem>(
  s: State,
  hd: Handlers,
  items: T[],
  text: (x: T) => string,
  section: string,
) {
  return h(
    "ul",
    { class: "vlist" },
    items.map((x) =>
      item(
        x.id,
        arrive(s, x.id),
        [h("p", {}, h("span", { class: aiText(s, x.provenance) }, text(x))), whereFrom(x.id, x.sourceText)],
        s.locked ? null : delBtn(text(x), () => hd.deleteItem(section, x.id)),
      ),
    ),
  );
}

/** The Plan step's panel: tests, nursing orders, advice, follow-up and referral. Medicines said here go to Prescription. */
export function renderPlanPane(el: HTMLElement, s: State, hd: Handlers): void {
  const p = s.note.plan;
  const fu = p.followUp;
  const ref = p.referral;
  const empty =
    !p.investigations.length && !p.nursing.length && !p.advice.length && !fu && !ref && !p.rx.length;
  replace(
    el,
    rowH(
      "Plan",
      "h-plan",
      stepTag(s, [
        ...p.investigations.map((x) => x.provenance),
        ...p.nursing.map((x) => x.provenance),
        ...p.advice.map((x) => x.provenance),
        fu?.provenance,
        ref?.provenance,
      ]),
    ),
    empty
      ? h(
          "p",
          { class: "lead" },
          "Say the tests, nursing orders, advice and follow-up, or type them in the box under the conversation.",
        )
      : kv([
          p.investigations.length
            ? [
                "Tests",
                list(
                  s,
                  hd,
                  p.investigations,
                  (x) =>
                    `${x.name}${x.urgency === "urgent" ? ", urgent" : ""}${x.specifics ? ` (${x.specifics})` : ""}`,
                  "investigations",
                ),
              ]
            : null,
          p.nursing.length ? ["Nursing", list(s, hd, p.nursing, (x) => x.details, "nursing")] : null,
          p.advice.length ? ["Advice", list(s, hd, p.advice, (x) => x.text, "advice")] : null,
          fu
            ? [
                "Follow-up",
                list(
                  s,
                  hd,
                  [fu],
                  (x) =>
                    `${x.afterValue != null ? `Review after ${amountText(x.afterValue, x.afterUnit)}` : "Review"}${x.condition ? `, ${x.condition}` : ""}`,
                  "followUp",
                ),
              ]
            : null,
          ref
            ? [
                "Referral",
                list(s, hd, [ref], (x) => `Refer to ${x.to}${x.reason ? `: ${x.reason}` : ""}`, "referral"),
              ]
            : null,
          p.rx.length
            ? [
                "Medicines",
                h("p", { class: "rx-note" }, `${plural(p.rx.length, "medicine")} went to the prescription.`),
              ]
            : null,
        ]),
    s.locked ? null : nextStep(hd, "Prescription", "review"),
  );
}
