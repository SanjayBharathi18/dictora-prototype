import { h } from "./dom.ts";

const KEY = "dictora:tour";
export const TOUR_STEPS = 9;

// Tour state lives in sessionStorage, never in the URL, so Exit, Close or a reload can't restart it
// (BUG-013, BUG-019). Values:
//   "home"              the tour is running on the queue page
//   "handoff:<visitId>" the queue page is opening the consult for this visit
//   "running:<visitId>" the consult part is playing
function read(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function write(value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, value);
  } catch {
    /* session storage unavailable: the tour still runs, it just can't hand over between pages */
  }
}

export function setTour(on: boolean): void {
  write(on ? "home" : null);
}

/** The queue page is about to open the consult for the tour visit. */
export function handOffTour(visitId: string): void {
  write(`handoff:${visitId}`);
}

/**
 * Called once when the consult page loads. "start" only right after the queue page handed this
 * visit over. Any other leftover state means a reload or a jump mid-tour: clear it, never replay
 * the script onto a visit that already has tour data (BUG-013).
 */
export function takeTourHandoff(visitId: string): "start" | "interrupted" | null {
  const v = read();
  if (v === null) return null;
  if (v === `handoff:${visitId}`) {
    write(`running:${visitId}`);
    return "start";
  }
  write(null);
  return "interrupted";
}

/** Called when the queue page loads. Clears a half-finished tour; the queue never auto-starts one. */
export function clearStaleTour(): boolean {
  if (read() === null) return false;
  write(null);
  return true;
}

// While the tour plays, the page outside the coach card is inert, and the pages ignore their
// shortcut keys: a judge's click or key can't add a segment, switch tabs or open the mic mid-beat
// and knock the script off (BUG-039). The page unlocks when the tour finishes or stops.
let lock: { els: HTMLElement[]; watch: MutationObserver } | null = null;

export function tourLocked(): boolean {
  return lock !== null;
}

function lockPage(keep: HTMLElement): void {
  if (lock) return;
  const els: HTMLElement[] = [];
  const add = (n: Node) => {
    if (n === keep || !(n instanceof HTMLElement) || n.inert || n.tagName === "SCRIPT") return;
    n.inert = true;
    els.push(n);
  };
  [...document.body.children].forEach(add);
  const watch = new MutationObserver((records) => records.forEach((r) => r.addedNodes.forEach(add)));
  watch.observe(document.body, { childList: true });
  lock = { els, watch };
}

function unlockPage(): void {
  if (!lock) return;
  lock.watch.disconnect();
  lock.els.forEach((el) => (el.inert = false));
  lock = null;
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
    unlockPage();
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
  lockPage(el);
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
      unlockPage();
    },
    /** A beat failed: say why, never "complete" (BUG-014). Close reloads the page as it is. */
    stop(message: string) {
      eyebrow.textContent = "Judge tour · stopped";
      text.textContent = message;
      voice.textContent = "You can carry on by hand, or start the tour again from the queue.";
      pauseBtn.remove();
      exitBtn.textContent = "Close";
      setTour(false);
      unlockPage();
    },
    remove() {
      unlockPage();
      el.remove();
    },
  };
}

export type Coach = ReturnType<typeof createCoach>;
