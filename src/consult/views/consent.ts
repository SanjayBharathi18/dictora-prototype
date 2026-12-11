import { h, icon, replace } from "../../lib/dom.ts";
import { fmtTime } from "../../lib/format.ts";
import { CONSENT_TEXT, languageName } from "../../../shared/i18n/languages.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";

/** The consent question in the patient's language, and how she answered (hard rule 5). */
export function renderConsent(el: HTMLElement, s: State, hd: Handlers): void {
  const lang = s.patient.preferredLanguage as LangCode;
  const c = s.visit.consent;
  replace(
    el,
    h(
      "div",
      { class: "consent-card" },
      h("p", { class: "eyebrow" }, `Spoken to the patient in ${languageName(lang)}`),
      h("p", { class: "consent-text", lang: lang.slice(0, 2) }, CONSENT_TEXT[lang]),
      h("p", { class: "muted" }, CONSENT_TEXT["en-IN"]),
      c
        ? h(
            "p",
            { class: `chip ${c.given ? "verified" : "danger"} big-chip` },
            icon(c.given ? "checkCircle" : "x"),
            c.given
              ? `Consent given (${c.method}, ${languageName(c.language)}, ${fmtTime(c.at)})${c.transcript ? ` — “${c.transcript}”` : ""}`
              : "Patient declined — recording is off. You can still dictate your own notes.",
          )
        : null,
      h(
        "div",
        { class: "row" },
        h(
          "button",
          {
            class: "btn primary lg",
            type: "button",
            disabled: s.ui.busy === "consent",
            onclick: () => hd.askConsent(),
          },
          icon("volume"),
          s.ui.busy === "consent"
            ? "Asking… (mic button cancels)"
            : c
              ? "Ask again"
              : "Play & listen for answer",
        ),
        h(
          "button",
          { class: "btn lg", type: "button", onclick: () => hd.consent(true, "tap") },
          icon("check"),
          "Patient agreed (tap)",
        ),
        h(
          "button",
          { class: "btn ghost", type: "button", onclick: () => hd.consent(false, "tap") },
          "Patient declined",
        ),
      ),
    ),
  );
}
