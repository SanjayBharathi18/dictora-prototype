import { h, icon, replace } from "../../lib/dom.ts";
import { STAGES, type Stage } from "../stages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";

/** The step tabs, and Send once the note is confirmed. */
export function renderTabs(el: HTMLElement, s: State, hd: Handlers): void {
  const n = s.note;
  const done: Record<Stage, boolean> = {
    consent: !!s.visit.consent,
    talk: n.conversation.length > 0 || n.qa.length > 0,
    diagnose: n.diagnosis.length > 0 || n.findings.exam.length > 0 || n.findings.vitalsProvenance != null,
    plan:
      n.plan.investigations.length + n.plan.nursing.length + n.plan.advice.length > 0 ||
      n.plan.followUp != null,
    review: s.locked,
    done: s.locked,
  };
  const current = (id: Stage) => s.stage === id || (id === "talk" && s.stage === "consent");
  // Arrow keys move between the stage buttons; only the current one is a Tab stop (BUG-058).
  if (!el.hasAttribute("data-arrows")) {
    el.setAttribute("data-arrows", "");
    el.addEventListener("keydown", (e) => {
      const ke = e as KeyboardEvent;
      if (
        ke.altKey ||
        ke.ctrlKey ||
        ke.metaKey ||
        !["ArrowRight", "ArrowLeft", "Home", "End"].includes(ke.key)
      )
        return;
      const tabs = [...el.querySelectorAll<HTMLButtonElement>("button.tab:not([disabled])")];
      const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      ke.preventDefault();
      const last = tabs.length - 1;
      const j =
        ke.key === "Home"
          ? 0
          : ke.key === "End"
            ? last
            : ke.key === "ArrowRight"
              ? i === last
                ? 0
                : i + 1
              : i === 0
                ? last
                : i - 1;
      tabs[j]!.focus();
    });
  }
  replace(
    el,
    h(
      "ol",
      {},
      STAGES.map((st, i) =>
        h(
          "li",
          {},
          h(
            "button",
            {
              type: "button",
              class: "tab",
              "aria-current": current(st.id) ? "step" : null,
              tabindex: current(st.id) ? null : "-1",
              disabled: s.locked && st.id !== "review" ? true : null,
              onclick: () => hd.goto(st.id),
            },
            h("span", { class: "tab-num" }, done[st.id] ? icon("check") : String(i + 1)),
            st.label,
          ),
        ),
      ),
      h(
        "li",
        {},
        h(
          "button",
          {
            type: "button",
            class: "tab",
            "aria-current": s.stage === "done" ? "step" : null,
            tabindex: s.stage === "done" ? null : "-1",
            disabled: s.locked ? null : true,
            title: s.locked ? null : "Confirm the prescription first",
            onclick: () => hd.goto("done"),
          },
          h("span", { class: "tab-num" }, icon("send")),
          "Send",
        ),
      ),
    ),
  );
}
