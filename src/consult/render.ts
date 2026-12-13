import { $, replace } from "../lib/dom.ts";
import { reducedMotion } from "../lib/ui.ts";
import type { DictationBoxes } from "./dictation.ts";
import type { Dock } from "./dock.ts";
import type { Handlers } from "./handlers.ts";
import { STAGES, type Stage } from "./stages.ts";
import type { State } from "./store.ts";
import { brief } from "./views/brief.ts";
import { renderConfirm } from "./views/confirm.ts";
import { renderConsent } from "./views/consent.ts";
import { renderDiagnosePane } from "./views/diagnosis.ts";
import { renderDone } from "./views/done.ts";
import { stepTag } from "./views/parts.ts";
import { renderPlanPane } from "./views/plan.ts";
import { renderRx } from "./views/rx.ts";
import { playSigning, type Signer } from "./views/signed.ts";
import { renderSteps } from "./views/steps.ts";
import { renderStrip } from "./views/strip.ts";
import { renderSummary } from "./views/summary.ts";
import { doctorShort, renderLines, renderTalkPane } from "./views/talk.ts";

const ORDER: Stage[] = ["consent", ...STAGES.map((x) => x.id), "done"];

/** The open step slides in from the side it lies on, so the doctor sees which way they moved. */
function slideIn(panel: HTMLElement, from: Stage | null, to: Stage): void {
  if (!from || reducedMotion()) return;
  const dir = Math.sign(ORDER.indexOf(to) - ORDER.indexOf(from)) || 1;
  const ease = getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim() || "ease-out";
  panel.animate(
    [
      { transform: `translateX(${dir * 28}px)`, opacity: 0 },
      { transform: "none", opacity: 1 },
    ],
    { duration: 320, easing: ease },
  );
}

/** Nothing has the focus, or what had it was just hidden. */
function focusLost(): boolean {
  const el = document.activeElement;
  return !el || el === document.body || (el instanceof HTMLElement && !el.checkVisibility());
}

/** Where the keyboard starts on a step: its dictation box, its main button, or the mic. */
function firstControl(s: State): HTMLElement | null {
  const visible = (sel: string) => {
    const el = document.querySelector<HTMLElement>(sel);
    return el?.checkVisibility() && !(el as HTMLButtonElement).disabled ? el : null;
  };
  switch (s.stage) {
    case "consent":
      return visible("#consent-body .btn.primary");
    case "talk":
      return visible("#talk-box") ?? visible(".ddock .mic");
    case "diagnose":
      return visible("#dx-box");
    case "plan":
      return visible("#plan-box");
    case "review":
      return visible("#to-send") ?? visible("#rx-box");
    case "done":
      return visible("#send-btn") ?? visible("#next-patient") ?? visible("#send-phone");
  }
}

/**
 * Draws the consult page for a state: the patient strip, the step row, the conversation with the open step's
 * dictation box and the dock, and the open step's panel. A confirmed note locks the boxes. Keeps the keyboard on a
 * useful control while the read-back moves from row to row, and plays the signature once, when the doctor has just
 * confirmed.
 */
export function createRenderer(deps: {
  boxes: DictationBoxes;
  dock: Pick<Dock, "render">;
  handlers: Handlers;
  /** The take-home QR, once the Send step has one. */
  qr: () => string | null;
  /** Whose signature goes on the confirmed note. */
  doctor: Signer;
}) {
  const { boxes, dock, handlers, doctor } = deps;
  const drShort = doctorShort(doctor.name);
  let shown: Stage | null = null;
  let wasLocked: boolean | null = null;
  let signNext = false;
  let wasReading = false;

  return function render(s: State): void {
    const before = document.activeElement;
    const inPanel = !!before && $("#panel").contains(before);
    const inDecide = !!before && $("#decide").contains(before);

    for (const box of Object.values(boxes)) {
      box.textarea.disabled = s.locked;
      box.el.hidden = box.el.dataset["stage"] !== s.stage || s.locked;
    }
    renderStrip($("#rail"), s, handlers);
    renderSteps($("#tabs"), s, handlers);
    renderLines(s, handlers, drShort, {
      consent: $("#consent-body"),
      transcript: $("#transcript"),
      head: $("#convo-head"),
      speaker: $("#speaker-seg"),
    });
    if (s.stage === "consent") renderConsent($("#consent-body"), s, handlers);

    const moved = shown !== s.stage;
    for (const p of document.querySelectorAll<HTMLElement>(".pane")) {
      p.hidden = p.dataset["stage"] !== s.stage;
      if (!p.hidden && moved) slideIn(p, shown, s.stage);
    }
    switch (s.stage) {
      case "consent":
        replace(
          $("#pane-consent"),
          brief(
            s,
            handlers,
            s.visit.consent?.given === false
              ? "Recording is off for this patient. You can still dictate your notes."
              : "Start recording after the patient's yes.",
          ),
        );
        break;
      case "talk":
        renderTalkPane($("#pane-talk"), s, handlers);
        break;
      case "diagnose":
        renderDiagnosePane($("#pane-diagnose"), s, handlers);
        break;
      case "plan":
        renderPlanPane($("#pane-plan"), s, handlers);
        break;
      case "review":
        replace(
          $("#rx-tag"),
          stepTag(
            s,
            s.note.plan.rx.map((r) => r.provenance),
          ),
        );
        renderRx($("#rx-body"), s, handlers);
        renderConfirm($("#confirm-area"), s, handlers, doctor);
        renderSummary($("#review-body"), s, handlers);
        break;
      case "done":
        renderDone($("#done-body"), s, handlers, deps.qr());
        break;
    }
    dock.render(s);
    // A new step, and the control the doctor used went with the old one: the keyboard goes on to this step's
    // first job, not to the top of the page. Not on the first draw: the page does not take the focus on load.
    if (moved && shown !== null && focusLost()) firstControl(s)?.focus({ preventScroll: true });
    shown = s.stage;

    // The read-back: from Read back or Confirm, the cursor goes to the row's Yes; when the last row is answered, to
    // Confirm. A control that was drawn away never leaves the keyboard at the top of the page.
    const reading = !!s.ui.readingId;
    if (s.stage === "review" && !s.locked) {
      const lost = !document.activeElement || document.activeElement === document.body;
      const yes = document.querySelector<HTMLElement>("#rx-body .rb-answer .btn");
      if (reading && yes && ((!wasReading && inDecide) || (inPanel && lost)))
        yes.focus({ preventScroll: true });
      else if (!reading && inPanel && lost)
        (document.getElementById("confirm-btn") ?? document.getElementById("readback-btn"))?.focus({
          preventScroll: true,
        });
    }
    wasReading = reading;

    // Signed in this tab just now: the pen draws and the stamp lands, once; the cursor goes on to Send.
    if (wasLocked === false && s.locked) signNext = true;
    wasLocked = s.locked;
    if (signNext && (s.stage === "review" || s.stage === "done")) {
      const block = document.querySelector(`#pane-${s.stage} .sign`);
      if (block) {
        signNext = false;
        playSigning(block);
        const lost = !document.activeElement || document.activeElement === document.body;
        if (lost || inDecide) document.getElementById("to-send")?.focus({ preventScroll: true });
      }
    }
  };
}
