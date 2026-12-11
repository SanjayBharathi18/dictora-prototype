import { $ } from "../lib/dom.ts";
import type { DictationBoxes } from "./dictation.ts";
import type { Dock } from "./dock.ts";
import type { Handlers } from "./handlers.ts";
import type { State } from "./store.ts";
import { renderConfirm } from "./views/confirm.ts";
import { renderConsent } from "./views/consent.ts";
import { renderDx, renderExam } from "./views/diagnosis.ts";
import { renderDone } from "./views/done.ts";
import { renderPlan } from "./views/plan.ts";
import { renderRail } from "./views/rail.ts";
import { renderReadBack } from "./views/readback.ts";
import { renderRx } from "./views/rx-table.ts";
import { renderSummary } from "./views/summary.ts";
import { renderTabs } from "./views/tabs.ts";
import { renderTalk } from "./views/talk.ts";

/**
 * Draws the consult page for a state: the patient rail, the tabs, the open step's panel and the dock. A
 * confirmed note locks the dictation boxes.
 */
export function createRenderer(deps: {
  boxes: DictationBoxes;
  dock: Pick<Dock, "render">;
  handlers: Handlers;
  /** The take-home QR, once the Send step has one. */
  qr: () => string | null;
}) {
  const { boxes, dock, handlers } = deps;
  return function render(s: State): void {
    for (const box of Object.values(boxes)) box.textarea.disabled = s.locked;
    renderRail($("#rail"), s, handlers);
    renderTabs($("#tabs"), s, handlers);
    for (const p of document.querySelectorAll<HTMLElement>(".panel"))
      p.hidden = p.dataset["stage"] !== s.stage;
    switch (s.stage) {
      case "consent":
        renderConsent($("#consent-body"), s, handlers);
        break;
      case "talk":
        renderTalk(s, handlers, {
          transcript: $("#transcript"),
          convo: $("#convo"),
          qa: $("#qa-list"),
          qaSummary: $("#qa-summary"),
          chief: $("#chief"),
          mentioned: $("#mentioned"),
          speaker: $("#speaker-seg"),
          lead: $("#talk-lead"),
        });
        break;
      case "diagnose":
        renderExam(s, handlers, { vitals: $("#vitals"), list: $("#exam-list") });
        renderDx($("#dx-list"), s, handlers);
        break;
      case "plan":
        renderPlan($("#plan-body"), s, handlers);
        break;
      case "review":
        renderReadBack($("#readback"), s, handlers);
        renderRx($("#rx-body"), s, handlers);
        renderSummary($("#review-body"), s, handlers);
        renderConfirm($("#confirm-area"), s, handlers);
        break;
      case "done":
        renderDone($("#done-body"), s, handlers, deps.qr());
        break;
    }
    dock.render(s);
  };
}
