import { h, icon, replace } from "../lib/dom.ts";

export type MicState = "idle" | "listening" | "processing" | "blocked" | "speaking";

export function createMicDock(opts: { onToggle: () => void }) {
  const button = h("button", {
    class: "mic",
    type: "button",
    "data-state": "idle",
    "aria-pressed": "false",
    "aria-label": "Start listening",
  });
  button.append(icon("mic"));
  const label = h("div", { class: "mic-label", "aria-live": "polite" }, "Tap or press F2 to listen");
  const sub = h("div", { class: "mic-sub" }, "");
  const levelBar = h("span");
  const level = h("div", { class: "level", "aria-hidden": "true" }, levelBar);
  const timer = h("div", { class: "timer", hidden: true }, "00:00");
  const langChip = h("div", { class: "dock-lang" });
  const el = h(
    "section",
    { class: "mic-dock", "aria-label": "Microphone" },
    button,
    label,
    level,
    timer,
    sub,
    langChip,
  );
  button.addEventListener("click", () => opts.onToggle());

  let started = 0;
  let tick = 0;
  const baseTitle = document.title;

  function setState(state: MicState, text?: string, subText?: string) {
    button.dataset["state"] = state === "speaking" ? "processing" : state;
    button.setAttribute("aria-pressed", String(state === "listening"));
    button.setAttribute("aria-label", state === "listening" ? "Stop listening" : "Start listening");
    (button as HTMLButtonElement).disabled = state === "blocked";
    replace(
      button,
      icon(
        state === "listening"
          ? "stop"
          : state === "blocked"
            ? "micOff"
            : state === "speaking"
              ? "volume"
              : "mic",
      ),
    );
    if (text !== undefined) label.textContent = text;
    if (subText !== undefined) sub.textContent = subText;
    if (state === "listening") {
      started = Date.now();
      timer.hidden = false;
      document.title = `● ${baseTitle}`;
      clearInterval(tick);
      tick = window.setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        timer.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
      }, 250);
    } else {
      clearInterval(tick);
      timer.hidden = true;
      timer.textContent = "00:00";
      document.title = baseTitle;
      levelBar.style.width = "0";
    }
  }

  return {
    el,
    setState,
    /** Shows which language the mic is listening in (or hides the chip). */
    setLangLabel(text: string | null) {
      langChip.textContent = text ?? "";
      langChip.hidden = !text;
    },
    setLevel(v: number) {
      levelBar.style.width = `${Math.round(v * 100)}%`;
    },
  };
}

export type MicDock = ReturnType<typeof createMicDock>;
