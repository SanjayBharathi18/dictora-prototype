import { h, replace } from "../../lib/dom.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { aiText, arrive, delBtn, editInput, kv, nextStep, rowH, stepTag, whereFrom } from "./parts.ts";
import { vitalsParts } from "./vitals.ts";

/** One value with its tools: what was said, where it came from, and Remove. */
export function item(
  id: string,
  cls: string,
  main: (HTMLElement | string | null)[],
  tool: HTMLElement | null,
): HTMLElement {
  return h(
    "li",
    { class: `v-row ${cls}`, "data-item": id },
    h("div", { class: "v-main" }, main),
    h("span", { class: "v-tools" }, tool),
  );
}

/**
 * The Diagnosis step's panel: the vitals as values to read at a glance, each examination finding, and the diagnosis
 * exactly as said (a tap edits it). Dictora never suggests one (docs/safety.md).
 */
export function renderDiagnosePane(el: HTMLElement, s: State, hd: Handlers): void {
  const f = s.note.findings;
  const vit = vitalsParts(f.vitals);
  const dx = s.note.diagnosis;
  const empty = !vit.length && !f.exam.length && !f.notes && !dx.length;
  replace(
    el,
    rowH(
      "Diagnosis",
      "h-dx",
      stepTag(s, [f.vitalsProvenance, ...f.exam.map((e) => e.provenance), ...dx.map((d) => d.provenance)]),
    ),
    empty
      ? h(
          "p",
          { class: "lead" },
          "Say the findings and the diagnosis, or type them in the box under the conversation.",
        )
      : kv([
          vit.length
            ? [
                "Vitals",
                h(
                  "ul",
                  { class: `vitals ${aiText(s, f.vitalsProvenance)}`, "aria-label": "Vitals" },
                  vit.map((v) => {
                    const [label, ...rest] = v.split(" ");
                    return h("li", {}, h("b", {}, label), " ", h("span", { class: "mono" }, rest.join(" ")));
                  }),
                ),
              ]
            : null,
          f.exam.length || f.notes
            ? [
                "Findings",
                h(
                  "ul",
                  { class: "vlist", id: "exam-list" },
                  f.exam.map((e) =>
                    item(
                      e.id,
                      arrive(s, e.id),
                      [
                        h(
                          "p",
                          {},
                          e.system !== "Other" && e.system !== "General" ? h("b", {}, `${e.system}: `) : null,
                          h("span", { class: aiText(s, e.provenance) }, e.finding),
                        ),
                        whereFrom(e.id, e.sourceText),
                      ],
                      s.locked ? null : delBtn(`finding: ${e.finding}`, () => hd.deleteItem("exam", e.id)),
                    ),
                  ),
                  f.notes ? h("li", { class: "v-row" }, h("p", {}, h("b", {}, "Notes: "), f.notes)) : null,
                ),
              ]
            : null,
          dx.length
            ? [
                "Diagnosis",
                h(
                  "ul",
                  { class: "vlist", id: "dx-list" },
                  dx.map((d) =>
                    item(
                      d.id,
                      `dx ${arrive(s, d.id)}`,
                      [
                        s.ui.editing?.id === d.id && !s.locked
                          ? editInput(d.text, (v) => hd.editDiagnosis(d.id, v))
                          : s.locked
                            ? h("p", { class: "dx-text" }, d.text)
                            : h(
                                "button",
                                {
                                  class: "dx-text",
                                  type: "button",
                                  title: "Edit",
                                  "aria-label": `Diagnosis: ${d.text}. Edit`,
                                  onclick: () => hd.startEdit(d.id, "text"),
                                },
                                h("span", { class: aiText(s, d.provenance) }, d.text),
                              ),
                        d.kind !== "provisional"
                          ? h(
                              "span",
                              {
                                class: `chip kind ${d.kind === "rule_out" ? "warn" : d.kind === "final" ? "verified" : "info"}`,
                              },
                              d.kind === "rule_out"
                                ? "Rule out"
                                : d.kind === "differential"
                                  ? "Differential"
                                  : "Final",
                            )
                          : null,
                        whereFrom(d.id, d.sourceText),
                      ],
                      s.locked
                        ? null
                        : delBtn(`diagnosis: ${d.text}`, () => hd.deleteItem("diagnosis", d.id)),
                    ),
                  ),
                ),
              ]
            : null,
        ]),
    h("p", { class: "why" }, "Dictora writes down only what you said. It never suggests a diagnosis."),
    s.locked ? null : nextStep(hd, "Plan", "plan"),
  );
}
