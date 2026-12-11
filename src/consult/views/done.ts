import { h, icon, replace } from "../../lib/dom.ts";
import { fmtDurationLong } from "../../lib/format.ts";
import { linkIsLocal } from "../../lib/share-link.ts";
import { languageName, nativeName } from "../../../shared/i18n/languages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";

// The Send step is rebuilt on every store update (the message loading, a send). The phone input
// lives across those renders, so what the doctor is typing is not reset and keeps focus (BUG-027).
let phoneInput: { visitId: string; el: HTMLInputElement } | null = null;
function sendPhoneInput(s: State): HTMLInputElement {
  if (phoneInput?.visitId !== s.visit.id)
    phoneInput = {
      visitId: s.visit.id,
      el: h("input", {
        id: "send-phone",
        class: "text phone-input",
        type: "tel",
        inputmode: "numeric",
        autocomplete: "off",
        maxlength: 14,
        placeholder: "10-digit mobile",
        value: s.patient.phone ?? "",
        "aria-describedby": "send-hint",
      }),
    };
  return phoneInput.el;
}

/** The Send step: printouts, the message to the patient's phone, her instructions and the take-home QR. */
export function renderDone(el: HTMLElement, s: State, hd: Handlers, qrDataUrl: string | null): void {
  const lang = s.patient.preferredLanguage;
  const hasNursing = s.note.plan.nursing.length > 0;
  const hasTests = s.note.plan.investigations.length > 0;
  const phone = sendPhoneInput(s);
  const typing = document.activeElement === phone;
  const caret = [phone.selectionStart, phone.selectionEnd] as const;
  const send = (channel: "whatsapp" | "sms" | "copy") => hd.send(channel, phone.value);
  replace(
    el,
    h(
      "div",
      { class: "done-head" },
      h(
        "p",
        { class: "chip verified big-chip" },
        icon("checkCircle"),
        `Prescription confirmed${s.visit.durationSeconds ? ` · ${fmtDurationLong(s.visit.durationSeconds)}` : ""}`,
      ),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "btn", type: "button", onclick: () => hd.print("rx") },
          icon("printer"),
          "Print prescription",
        ),
        hasTests
          ? h(
              "button",
              { class: "btn", type: "button", onclick: () => hd.print("lab") },
              icon("flask"),
              "Print lab slip",
            )
          : null,
        hasNursing
          ? h("a", { class: "btn", href: "/nursing/" }, icon("syringe"), "Sent to nurse board ✓")
          : null,
        h("a", { class: "btn", href: "/pharmacy/" }, icon("pill"), "Pharmacy view"),
      ),
    ),
    h(
      "section",
      { class: "send-card", "aria-labelledby": "h-send" },
      h("h2", { id: "h-send" }, icon("send"), " Send prescription to the patient"),
      h(
        "p",
        { class: "muted", id: "send-hint" },
        `The message is in ${languageName(lang)} with the medicine schedule in English, and a link to hear it again.`,
      ),
      h(
        "div",
        { class: "row send-row" },
        h("label", { for: "send-phone", class: "send-label" }, "Patient mobile"),
        h("span", { class: "phone-prefix" }, "+91"),
        phone,
        h(
          "button",
          { class: "btn primary lg", type: "button", onclick: () => send("whatsapp") },
          icon("send"),
          "Send on WhatsApp",
        ),
        h("button", { class: "btn lg", type: "button", onclick: () => send("sms") }, "Send SMS"),
        h("button", { class: "btn ghost", type: "button", onclick: () => send("copy") }, "Copy message"),
      ),
      s.ui.sent ? h("p", { class: "chip verified" }, icon("check"), s.ui.sent) : null,
      h(
        "details",
        { class: "message-preview" },
        h("summary", {}, "Message preview"),
        h("pre", { lang: lang.slice(0, 2) }, s.ui.message ?? "Preparing the message…"),
      ),
    ),
    h(
      "section",
      { class: "instructions-card" },
      h(
        "div",
        { class: "row between" },
        h("h2", {}, `Patient instructions · ${nativeName(lang)}`),
        h(
          "button",
          { class: "btn primary", type: "button", id: "play-btn", onclick: () => hd.play(lang) },
          icon("play"),
          "Play for patient",
        ),
      ),
      !s.ui.instructions && s.ui.instructionsError
        ? h(
            "p",
            { class: "instructions-text", role: "alert" },
            `${s.ui.instructionsError} `,
            h("button", { class: "btn", type: "button", onclick: () => hd.retryInstructions(lang) }, "Retry"),
          )
        : h(
            "p",
            { class: "instructions-text", lang: lang.slice(0, 2) },
            s.ui.instructions?.text ?? "Preparing instructions…",
          ),
      h(
        "div",
        { class: "row take-home" },
        qrDataUrl
          ? h("img", { src: qrDataUrl, alt: "QR code: take-home instructions", width: 132, height: 132 })
          : null,
        h(
          "div",
          {},
          h(
            "p",
            {},
            h("strong", {}, "Take-home: "),
            "the patient scans to hear the instructions again at home.",
          ),
          s.ui.shareUrl
            ? h("a", { href: s.ui.shareUrl, target: "_blank", rel: "noopener" }, s.ui.shareUrl)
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
    ),
    h(
      "div",
      { class: "row end" },
      h(
        "button",
        { class: "btn primary lg", type: "button", onclick: () => hd.nextPatient() },
        "Next patient",
        icon("right"),
      ),
    ),
  );
  if (typing) {
    phone.focus({ preventScroll: true });
    phone.setSelectionRange(caret[0], caret[1]);
  }
}
