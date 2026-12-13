import { h, icon } from "../../lib/dom.ts";
import { STAGES, type Stage } from "../stages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";

/** The steps in order: the four steps of the note, then Send. Consent is asked inside Q&A, before it. */
const STEPS: { id: Stage; label: string }[] = [...STAGES, { id: "done", label: "Send" }];

type Mark = "done" | "declined" | null;

function marks(s: State): Record<Stage, Mark> {
  const n = s.note;
  const c = s.visit.consent;
  const has = (yes: boolean): Mark => (yes ? "done" : null);
  return {
    consent: null,
    // Q&A: written up, or the patient said no to recording (the doctor dictates the rest).
    talk: n.conversation.length > 0 || n.qa.length > 0 ? "done" : c?.given === false ? "declined" : null,
    diagnose: has(
      n.diagnosis.length > 0 || n.findings.exam.length > 0 || n.findings.vitalsProvenance != null,
    ),
    plan: has(
      n.plan.investigations.length + n.plan.nursing.length + n.plan.advice.length > 0 ||
        n.plan.followUp != null,
    ),
    review: has(s.locked),
    done: has(s.locked && Boolean(s.ui.sent)),
  };
}

/**
 * Arrow keys move between the enabled steps; only the current one is a Tab stop. Built once: the buttons
 * stay, so the highlight slides from step to step and a tick fades in where a step is done.
 */
function build(el: HTMLElement, hd: Handlers): HTMLButtonElement[] {
  const buttons = STEPS.map((st, i) =>
    h(
      "button",
      { type: "button", class: "step", "data-step": st.id, onclick: () => hd.goto(st.id) },
      h(
        "span",
        { class: "n", "aria-hidden": "true" },
        h("span", { class: "num" }, String(i + 1)),
        icon("check"),
        icon("x"),
      ),
      h("span", { class: "lbl" }, st.label),
      h("span", { class: "visually-hidden state" }),
    ),
  );
  el.append(
    h("span", { class: "hl", "aria-hidden": "true" }),
    h(
      "ol",
      {},
      buttons.map((b) => h("li", {}, b)),
    ),
  );
  el.style.setProperty("--n", String(STEPS.length));
  el.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key))
      return;
    const live = buttons.filter((b) => !b.disabled);
    const i = live.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    const last = live.length - 1;
    const j =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? last
          : e.key === "ArrowRight"
            ? i === last
              ? 0
              : i + 1
            : i === 0
              ? last
              : i - 1;
    live[j]!.focus();
  });
  return buttons;
}

const built = new WeakMap<HTMLElement, HTMLButtonElement[]>();

/** The step row: where the doctor is, what is done, and Send once the note is confirmed. */
export function renderSteps(el: HTMLElement, s: State, hd: Handlers): void {
  let buttons = built.get(el);
  if (!buttons) {
    buttons = build(el, hd);
    built.set(el, buttons);
  }
  const mark = marks(s);
  // Consent is the start of Q&A: the first step is lit while the patient is asked.
  const at = s.stage === "consent" ? 0 : STEPS.findIndex((st) => st.id === s.stage);
  el.style.setProperty("--i", String(Math.max(0, at)));
  STEPS.forEach((st, i) => {
    const b = buttons[i]!;
    const current = i === at;
    const off = (s.locked && st.id !== "review" && st.id !== "done") || (!s.locked && st.id === "done");
    if (current) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
    b.tabIndex = current ? 0 : -1;
    b.disabled = off;
    b.title = !s.locked && st.id === "done" ? "Confirm the prescription first" : "";
    b.classList.toggle("done", mark[st.id] === "done");
    b.classList.toggle("declined", mark[st.id] === "declined");
    const state = b.querySelector(".state");
    if (state)
      state.textContent = mark[st.id] === "done" ? ", done" : mark[st.id] === "declined" ? ", declined" : "";
  });
}
