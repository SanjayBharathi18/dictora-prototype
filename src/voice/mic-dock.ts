import { h, icon } from "../lib/dom.ts";

export type MicState = "idle" | "listening" | "processing" | "blocked" | "speaking";

const BARS = 32;

/**
 * The dock band of a capture screen: the mic, what a tap does now (announced) with a line under it, and the wave.
 * Listening, the button and the wave turn lime (lime has one job: the mic is live), the wave follows the voice and
 * the elapsed time shows; transcribing, the wave thinks; speaking, it speaks. A red dot shows in the tab title
 * while it records.
 */
export function createMicDock(opts: { onToggle: () => void }) {
  const mic = icon("mic", { fill: true });
  const stop = icon("stop", { fill: true });
  const swap = h("span", { class: "swap" }, mic, stop);
  const button = h(
    "button",
    {
      class: "mic",
      type: "button",
      "data-state": "idle",
      "aria-pressed": "false",
      "aria-label": "Start listening",
      "aria-keyshortcuts": "F2",
      title: "Tap, or press F2",
    },
    swap,
  );
  const label = h("b", { "aria-live": "polite" }, "Tap or press F2 to listen");
  const sub = h("span", { class: "vsub" });
  const timer = h("span", { class: "timer mono", hidden: true }, "00:00");
  const bars = Array.from({ length: BARS }, (_, k) => {
    const i = h("i");
    i.style.setProperty("--k", String(k));
    return i;
  });
  const wave = h("div", { class: "wave", "aria-hidden": "true" }, bars);
  const el = h(
    "div",
    { class: "ddock-in", "data-state": "idle" },
    button,
    h("div", { class: "vtext" }, label, h("span", { class: "vline" }, sub, timer)),
    wave,
  );
  button.addEventListener("click", () => opts.onToggle());

  let started = 0;
  let tick = 0;
  let langLabel = "";
  let subText = "";
  let heard = 0;
  const baseTitle = document.title;
  // The last levels heard, oldest first: the wave scrolls left as the voice goes on.
  const levels = new Array<number>(BARS).fill(0);
  const drawLevels = () =>
    bars.forEach((b, i) => (b.style.height = levels[i] ? `${(4 + levels[i]! * 36).toFixed(1)}px` : ""));
  const showSub = () => (sub.textContent = subText || langLabel);

  function setState(state: MicState, text?: string, subLine?: string) {
    const shown = state === "speaking" ? "processing" : state;
    button.dataset["state"] = shown;
    el.dataset["state"] = state;
    button.setAttribute("aria-pressed", String(state === "listening"));
    button.setAttribute("aria-label", state === "listening" ? "Stop listening" : "Start listening");
    (button as HTMLButtonElement).disabled = state === "blocked";
    swap.classList.toggle("on", state === "listening");
    wave.classList.toggle("on", state === "listening");
    wave.classList.toggle("think", state === "processing");
    wave.classList.toggle("speak", state === "speaking");
    if (text !== undefined) label.textContent = text;
    if (subLine !== undefined) subText = subLine;
    showSub();
    if (state === "listening") {
      if (!started) started = Date.now();
      timer.hidden = false;
      document.title = `● ${baseTitle}`;
      clearInterval(tick);
      tick = window.setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        timer.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
        // No level for a while (some mics give none): the wave breathes instead of lying flat.
        wave.classList.toggle("lvl", Date.now() - heard < 400);
      }, 250);
    } else {
      started = 0;
      clearInterval(tick);
      timer.hidden = true;
      timer.textContent = "00:00";
      document.title = baseTitle;
      levels.fill(0);
      wave.classList.remove("lvl");
      drawLevels();
    }
  }

  return {
    el,
    setState,
    /** The line under the label when nothing else is said there: which language the mic listens in. */
    setLangLabel(text: string | null) {
      langLabel = text ?? "";
      showSub();
    },
    /** The line under the label: what it heard, or what it is doing. */
    setSub(text: string) {
      subText = text;
      showSub();
    },
    /** The input level, 0 to 1, while the mic listens. */
    setLevel(v: number) {
      heard = Date.now();
      wave.classList.add("lvl");
      levels.shift();
      levels.push(Math.max(0, Math.min(1, v)));
      drawLevels();
    },
  };
}
