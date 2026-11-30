import { h } from "./dom.ts";

const KEY = "dictora:tour";
export const TOUR_STEPS = 9;

export function tourActive(): boolean {
  try {
    return sessionStorage.getItem(KEY) === "on";
  } catch {
    return new URLSearchParams(location.search).get("tour") === "1";
  }
}

export function setTour(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(KEY, "on");
    else sessionStorage.removeItem(KEY);
  } catch {
    /* session storage unavailable */
  }
}

export function createCoach(onExit: () => void) {
  const eyebrow = h("div", { class: "eyebrow" });
  const text = h("p");
  const voice = h("p", { class: "voice-note" });
  const progress = h("progress", { max: TOUR_STEPS, value: 0 });
  const pauseBtn = h("button", { class: "btn", type: "button" }, "Pause");
  const exitBtn = h("button", { class: "btn", type: "button" }, "Exit tour");
  const el = h(
    "aside",
    { class: "coach", role: "status", "aria-live": "polite", "aria-label": "Judge tour" },
    eyebrow,
    text,
    voice,
    progress,
    h("div", { class: "row" }, pauseBtn, exitBtn),
  );
  let paused = false;
  let resumeFns: (() => void)[] = [];
  pauseBtn.addEventListener("click", () => {
    paused = !paused;
    pauseBtn.textContent = paused ? "Resume" : "Pause";
    if (!paused) {
      const fns = resumeFns;
      resumeFns = [];
      fns.forEach((f) => f());
    }
  });
  exitBtn.addEventListener("click", () => {
    setTour(false);
    el.remove();
    onExit();
  });
  el.setAttribute("popover", "manual");
  document.body.append(el);
  const front = () => {
    try {
      if (el.matches(":popover-open")) el.hidePopover();
      el.showPopover();
    } catch {
      /* popover unsupported: stays as a fixed card */
    }
  };
  front();
  return {
    front,
    step(n: number, message: string, voiceNote = "") {
      eyebrow.textContent = `Judge tour · step ${n} of ${TOUR_STEPS}`;
      text.textContent = message;
      voice.textContent = voiceNote ? `🎙 ${voiceNote}` : "";
      progress.value = n;
    },
    async gate(): Promise<void> {
      if (!paused) return;
      await new Promise<void>((r) => resumeFns.push(r));
    },
    finish(actions: HTMLElement) {
      eyebrow.textContent = "Judge tour · complete";
      progress.value = TOUR_STEPS;
      pauseBtn.remove();
      exitBtn.textContent = "Close";
      el.insertBefore(actions, el.lastElementChild);
      setTour(false);
    },
    remove() {
      el.remove();
    },
  };
}

export type Coach = ReturnType<typeof createCoach>;
