import { h, icon, replace } from "../../lib/dom.ts";
import { sexLabel } from "../../lib/format.ts";
import { amountText } from "../../../shared/clinical/readback.ts";
import { languageName } from "../../../shared/i18n/languages.ts";
import type { Stage } from "../stages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { vitalsParts } from "./vitals.ts";

/** The full record summary under the Prescription step, each section with an Edit link to its step. */
export function renderSummary(el: HTMLElement, s: State, hd: Handlers): void {
  const n = s.note;
  const vit = vitalsParts(n.findings.vitals);
  const sec = (title: string, stage: Stage, body: (HTMLElement | string | null)[] | HTMLElement | string) =>
    h(
      "section",
      { class: "review-sec" },
      h(
        "div",
        { class: "row between" },
        h("h3", {}, title),
        s.locked
          ? null
          : h(
              "button",
              { class: "btn sm ghost", type: "button", onclick: () => hd.goto(stage) },
              icon("pencil"),
              "Edit",
            ),
      ),
      body,
    );
  replace(
    el,
    sec(
      "Patient",
      "consent",
      h(
        "p",
        {},
        `${s.patient.name} · ${s.patient.ageYears ?? "—"} y · ${sexLabel(s.patient.sex)} · ${s.patient.mrn} · Token ${s.visit.tokenNo} · ${languageName(s.patient.preferredLanguage)}`,
        s.visit.consent?.given
          ? h("span", { class: "chip verified" }, "Consent ✓")
          : h("span", { class: "chip warn" }, "No consent"),
      ),
    ),
    sec("History (C/O)", "talk", [
      n.chiefComplaint ? h("p", {}, h("strong", {}, n.chiefComplaint)) : null,
      n.qa.length
        ? h(
            "ul",
            { class: "plain qa-compact" },
            n.qa.map((q) => h("li", {}, h("b", {}, "Q "), q.question, " — ", h("b", {}, "A "), q.answer)),
          )
        : h("p", { class: "faint" }, "No history recorded."),
    ]),
    sec("Examination (O/E)", "diagnose", [
      vit.length ? h("p", { class: "num" }, vit.join(" · ")) : null,
      n.findings.exam.length
        ? h("p", {}, n.findings.exam.map((e) => e.finding).join("; "))
        : h("p", { class: "faint" }, "No findings recorded."),
    ]),
    sec(
      "Diagnosis",
      "diagnose",
      n.diagnosis.length
        ? h(
            "p",
            {},
            n.diagnosis
              .map((d) =>
                d.kind === "rule_out" ? `R/O ${d.text}` : d.kind === "differential" ? `DD ${d.text}` : d.text,
              )
              .join("; "),
          )
        : h("p", { class: "faint" }, "No diagnosis recorded."),
    ),
    sec("Tests · Nursing · Advice · Follow-up", "plan", [
      n.plan.investigations.length
        ? h("p", {}, icon("flask"), " ", n.plan.investigations.map((i) => i.name).join(" · "))
        : null,
      n.plan.nursing.length
        ? h("p", {}, icon("syringe"), " ", n.plan.nursing.map((i) => i.details).join(" · "))
        : null,
      n.plan.advice.length
        ? h("p", {}, icon("info"), " ", n.plan.advice.map((i) => i.text).join(" · "))
        : null,
      n.plan.followUp
        ? h(
            "p",
            {},
            icon("calendar"),
            " ",
            n.plan.followUp.afterValue != null
              ? `Review after ${amountText(n.plan.followUp.afterValue, n.plan.followUp.afterUnit)}`
              : "Review",
            n.plan.followUp.condition ? ` · ${n.plan.followUp.condition}` : "",
          )
        : null,
    ]),
  );
}
