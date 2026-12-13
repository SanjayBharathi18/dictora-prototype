import { h, icon, replace } from "../../lib/dom.ts";
import { fmtTime } from "../../lib/format.ts";
import { CONSENT_TEXT, languageName } from "../../../shared/i18n/languages.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { cap, possessive, pronoun } from "./parts.ts";

/**
 * Consent first (docs/safety.md), in the conversation column before any line: the question in the patient's
 * language, and the answer, tapped by the doctor or heard when the app asks aloud. Nothing plays by itself.
 */
export function renderConsent(el: HTMLElement, s: State, hd: Handlers): void {
  const lang = s.patient.preferredLanguage as LangCode;
  const c = s.visit.consent;
  const asking = s.ui.busy === "consent";
  const they = pronoun(s);
  const english = lang === "en-IN";
  const them = they === "she" ? "her" : they === "he" ? "him" : they;
  replace(
    el,
    h(
      "div",
      { class: `consent ${c ? (c.given ? "given" : "declined") : ""}` },
      h("h3", { class: "consent-t", id: "h-consent" }, `Recording needs ${possessive(s)} yes first`),
      h("p", {}, english ? `Ask ${them}:` : `Ask ${them} in ${languageName(lang)}:`),
      h("p", { class: "ta", lang: lang.slice(0, 2) }, CONSENT_TEXT[lang]),
      h(
        "p",
        { class: "en" },
        english ? "" : `“${CONSENT_TEXT["en-IN"]}” `,
        `Say it, or let the app ask ${them} aloud.`,
      ),
      c
        ? h(
            "p",
            { class: `consent-result ${c.given ? "yes" : "no"}`, role: "status" },
            icon(c.given ? "checkCircle" : "ban", { fill: c.given }),
            c.given
              ? h(
                  "span",
                  {},
                  `Consent given by ${c.method}, in ${languageName(c.language)}, at ${fmtTime(c.at)}.`,
                  c.transcript ? [" ", h("q", { lang: c.language.slice(0, 2) }, c.transcript)] : null,
                )
              : h(
                  "span",
                  {},
                  "Declined. Recording is off for this patient; you can still dictate your notes.",
                ),
          )
        : null,
      h(
        "div",
        { class: "consent-actions" },
        h(
          "button",
          { class: "btn primary", type: "button", onclick: () => hd.consent(true, "tap") },
          icon("check"),
          `${cap(they)} said yes`,
        ),
        h(
          "button",
          { class: "btn outline", type: "button", onclick: () => hd.consent(false, "tap") },
          `${cap(they)} said no`,
        ),
        h(
          "button",
          { class: "btn ghost ask", type: "button", disabled: asking, onclick: () => hd.askConsent() },
          icon(asking ? "loader" : "volume"),
          asking ? "Asking… Esc stops" : c ? "Ask again" : "Ask aloud",
        ),
      ),
    ),
  );
}
