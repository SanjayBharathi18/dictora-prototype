import { h, replace } from "../../lib/dom.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { delBtn, draftClass, editInput, tag } from "./parts.ts";
import { vitalsParts } from "./vitals.ts";

/** The Diagnosis step's findings: vitals, examination and notes, as bullets. */
export function renderExam(s: State, hd: Handlers, els: { vitals: HTMLElement; list: HTMLElement }): void {
  const prov = s.note.findings.vitalsProvenance;
  const vit = vitalsParts(s.note.findings.vitals);
  replace(els.vitals);
  els.vitals.hidden = true;
  const items = s.note.findings.exam;
  replace(
    els.list,
    vit.length || items.length || s.note.findings.notes
      ? h(
          "ul",
          { class: "bullets" },
          vit.length
            ? h(
                "li",
                { class: draftClass(s, prov) },
                h("b", {}, "Vitals: "),
                h("span", { class: "num" }, vit.join(" · ")),
                " ",
                prov ? tag(s, prov) : null,
              )
            : null,
          items.map((e) =>
            h(
              "li",
              {
                class: `${draftClass(s, e.provenance)} ${s.ui.highlight.has(e.id) ? "new-item" : ""}`,
              },
              e.system !== "Other" && e.system !== "General" ? h("b", {}, `${e.system}: `) : null,
              e.finding,
              " ",
              tag(s, e.provenance),
              s.locked ? null : delBtn(`finding: ${e.finding}`, () => hd.deleteItem("exam", e.id)),
            ),
          ),
          s.note.findings.notes ? h("li", {}, h("b", {}, "Notes: "), s.note.findings.notes) : null,
        )
      : h(
          "p",
          { class: "faint empty-line" },
          "Vitals and examination findings you speak appear here as bullets.",
        ),
  );
}

/** The Diagnosis step's diagnosis list, exactly as said; a click on one edits it. */
export function renderDx(el: HTMLElement, s: State, hd: Handlers): void {
  replace(
    el,
    s.note.diagnosis.length
      ? h(
          "ul",
          { class: "bullets dx-list" },
          s.note.diagnosis.map((d) =>
            h(
              "li",
              {
                class: `dx ${draftClass(s, d.provenance)} ${s.ui.highlight.has(d.id) ? "new-item" : ""}`,
              },
              s.ui.editing?.id === d.id
                ? editInput(d.text, (v) => hd.editText("diagnosis", d.id, v))
                : h(
                    "button",
                    {
                      class: "linklike dx-text",
                      type: "button",
                      title: "Click to edit",
                      onclick: () => hd.startEdit(d.id, "text"),
                    },
                    d.text,
                  ),
              " ",
              d.kind !== "provisional"
                ? h(
                    "span",
                    {
                      class: `chip ${d.kind === "rule_out" ? "warn" : d.kind === "final" ? "verified" : "info"}`,
                    },
                    d.kind === "rule_out" ? "Rule out" : d.kind === "differential" ? "Differential" : "Final",
                  )
                : null,
              tag(s, d.provenance),
              s.locked ? null : delBtn(`diagnosis: ${d.text}`, () => hd.deleteItem("diagnosis", d.id)),
            ),
          ),
        )
      : h(
          "p",
          { class: "faint empty-line" },
          "The diagnosis you dictate appears here as bullets, exactly as said.",
        ),
  );
}
