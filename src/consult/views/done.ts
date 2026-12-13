import { h, icon, replace } from "../../lib/dom.ts";
import { linkIsLocal } from "../../lib/share-link.ts";
import { cta, reducedMotion } from "../../lib/ui.ts";
import { languageName } from "../../../shared/i18n/languages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { cap, possessive, rowH } from "./parts.ts";

/*
 * The Send step is drawn again on every store update (the message loading, a send). Its frame lives across those
 * renders: the number being typed keeps its caret, an open section stays open, and the slip prints once
 * per send.
 */
type Dom = {
  visitId: string;
  root: HTMLElement;
  lead: HTMLElement;
  phone: HTMLInputElement;
  out: HTMLElement;
  actions: HTMLElement;
  instr: HTMLElement;
  instrSum: HTMLElement;
  more: HTMLElement;
  sent: string | null;
};
let dom: Dom | null = null;

function build(s: State, hd: Handlers): Dom {
  const phone = h("input", {
    id: "send-phone",
    class: "text phone-input mono",
    type: "tel",
    inputmode: "numeric",
    autocomplete: "off",
    maxlength: 14,
    placeholder: "10-digit mobile",
    value: s.patient.phone ?? "",
    "aria-describedby": "send-lead",
  });
  const lead = h("p", { class: "lead", id: "send-lead" });
  const out = h("div", { class: "send-out" });
  const actions = h("div", { class: "confirm-row send-actions" });
  const instrSum = h("summary", {});
  const instr = h("div", { class: "more-body" });
  const more = h("div", { class: "more-body" });
  const root = h(
    "form",
    {
      class: "send",
      "aria-labelledby": "h-send",
      onsubmit: (e: Event) => {
        e.preventDefault();
        hd.send("whatsapp", phone.value);
      },
    },
    rowH("Send", "h-send", h("span", { class: "chip verified tag" }, icon("check"), "Doctor-verified")),
    lead,
    h(
      "div",
      { class: "send-row" },
      h("label", { for: "send-phone" }, "Mobile"),
      h("span", { class: "phone-field" }, h("span", { class: "mono", "aria-hidden": "true" }, "+91"), phone),
    ),
    out,
    // After the slip, so the eye goes from the paper to Next patient; it stays in view when the slip is long.
    actions,
    h("details", { class: "more" }, instrSum, instr),
    h("details", { class: "more" }, h("summary", {}, "More ways to send and print"), more),
  );
  return { visitId: s.visit.id, root, lead, phone, out, actions, instr, instrSum, more, sent: null };
}

/** The message comes out of the slot as a slip, in short steps like a receipt printer, then the line says where it went. */
function renderOut(d: Dom, s: State): void {
  const sent = s.ui.sent;
  if (sent === d.sent) return;
  d.sent = sent;
  if (!sent) return replace(d.out);
  const slip = h(
    "div",
    { class: "slip", lang: s.patient.preferredLanguage.slice(0, 2) },
    h("div", { class: "slip-text" }, s.ui.message ?? ""),
    h("div", { class: "muted" }, "Doctor-verified record. AI-assisted transcription."),
  );
  const ok = h(
    "p",
    { class: "sent-ok", role: "status" },
    icon("checkCircle", { fill: true }),
    h("span", {}, sent),
  );
  replace(
    d.out,
    h(
      "div",
      { class: "printer", "aria-hidden": "true" },
      h("div", { class: "slot" }),
      h("div", { class: "paper-wrap" }, slip),
    ),
    ok,
  );
  if (reducedMotion()) return;
  const stops = [{ transform: "translateY(-101%)", offset: 0 }];
  for (let k = 1; k <= 10; k++) {
    const y = `translateY(${(-101 + k * 10.1).toFixed(1)}%)`;
    stops.push({ transform: y, offset: (k * 10 - 4) / 100 }, { transform: y, offset: (k * 10) / 100 });
  }
  slip.animate(stops, { duration: 1750, delay: 150, easing: "linear", fill: "backwards" });
  const ease = getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim() || "ease-out";
  ok.animate(
    [
      { opacity: 0, transform: "translateY(8px) scale(0.97)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 420, delay: 1950, easing: ease, fill: "backwards" },
  );
}

function renderInstructions(d: Dom, s: State, hd: Handlers, qrDataUrl: string | null): void {
  const lang = s.patient.preferredLanguage;
  d.instrSum.textContent = `${cap(possessive(s))} instructions in ${languageName(lang)}`;
  replace(
    d.instr,
    h(
      "div",
      { class: "row" },
      h(
        "button",
        { class: "btn sm", type: "button", id: "play-btn", onclick: () => hd.play(lang) },
        icon("play"),
        "Play aloud",
      ),
    ),
    !s.ui.instructions && s.ui.instructionsError
      ? h(
          "p",
          { class: "instructions-text error", role: "alert" },
          `${s.ui.instructionsError} `,
          h(
            "button",
            { class: "btn sm", type: "button", onclick: () => hd.retryInstructions(lang) },
            "Retry",
          ),
        )
      : h(
          "p",
          { class: `instructions-text ${s.ui.instructions ? "" : "faint"}`, lang: lang.slice(0, 2) },
          s.ui.instructions?.text ?? "Writing the instructions…",
        ),
    h(
      "div",
      { class: "take-home" },
      qrDataUrl
        ? h("img", { src: qrDataUrl, alt: "QR code for the take-home instructions", width: 112, height: 112 })
        : null,
      h(
        "div",
        {},
        h("p", {}, `Scanned at home, it plays these instructions again.`),
        s.ui.shareUrl
          ? h(
              "a",
              { class: "share-url mono", href: s.ui.shareUrl, target: "_blank", rel: "noopener" },
              s.ui.shareUrl,
            )
          : null,
        s.ui.shareUrl && linkIsLocal(s.ui.shareUrl)
          ? h(
              "p",
              { class: "chip warn" },
              "This QR only works on this computer. Open Dictora by its network address (or set PUBLIC_URL) so a phone can scan it.",
            )
          : null,
      ),
    ),
  );
}

function renderMore(d: Dom, s: State, hd: Handlers): void {
  const hasTests = s.note.plan.investigations.length > 0;
  const hasNursing = s.note.plan.nursing.length > 0;
  replace(
    d.more,
    h(
      "div",
      { class: "row" },
      h(
        "button",
        { class: "btn sm", type: "button", onclick: () => hd.send("sms", d.phone.value) },
        icon("sms"),
        "Send SMS",
      ),
      h(
        "button",
        { class: "btn sm", type: "button", onclick: () => hd.send("copy", d.phone.value) },
        icon("copy"),
        "Copy message",
      ),
      hasTests
        ? h(
            "button",
            { class: "btn sm", type: "button", onclick: () => hd.print("lab") },
            icon("flask"),
            "Print lab slip",
          )
        : null,
      hasNursing ? h("a", { class: "btn sm", href: "/nursing/" }, icon("syringe"), "Nurse board") : null,
    ),
    h(
      "pre",
      { class: "message-preview", lang: s.patient.preferredLanguage.slice(0, 2) },
      s.ui.message ?? "Preparing the message…",
    ),
  );
}

/**
 * The Send step: the summary to the patient's phone in their language, and a print. Once sent, the slip
 * prints and the line says where it went, then Next patient. The instructions with the take-home QR, SMS, copy and
 * the other prints wait in two sections.
 */
export function renderDone(el: HTMLElement, s: State, hd: Handlers, qrDataUrl: string | null): void {
  if (dom?.visitId !== s.visit.id) dom = build(s, hd);
  const d = dom;
  if (d.root.parentElement !== el) el.replaceChildren(d.root);
  const lang = languageName(s.patient.preferredLanguage);
  const their = possessive(s);
  d.lead.textContent = `${cap(their)} summary goes to ${their} phone in ${lang}, with the prescription. Print gives the black-on-white copy.`;
  // Once sent, the slip says it instead.
  d.lead.hidden = Boolean(s.ui.sent);
  renderOut(d, s);
  replace(
    d.actions,
    h(
      "button",
      {
        class: "btn outline",
        type: "button",
        "aria-label": "Print the prescription",
        onclick: () => hd.print("rx"),
      },
      icon("printer"),
      "Print",
    ),
    s.ui.sent
      ? [
          h("button", { class: "btn outline", type: "submit" }, icon("send"), "Send again"),
          cta("Next patient", { onclick: () => hd.nextPatient(), id: "next-patient" }),
        ]
      : h(
          "button",
          { class: "btn primary lg", type: "submit", id: "send-btn" },
          icon("send"),
          `Send to ${their} phone`,
        ),
  );
  renderInstructions(d, s, hd, qrDataUrl);
  renderMore(d, s, hd);
}
