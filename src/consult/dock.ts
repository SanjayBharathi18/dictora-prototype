import { $, h } from "../lib/dom.ts";
import { createMicDock } from "../voice/mic-dock.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import type { Stage } from "./stages.ts";
import type { State } from "./store.ts";

/**
 * The mic dock beside the steps, with the voice commands and keys under it. It says what the mic button
 * does on each step, what the mic is doing now, and which language it listens in.
 */
export function createDock(opts: { onToggle: () => void; lang: () => LangCode }) {
  const dock = createMicDock({ onToggle: opts.onToggle });
  const area = $("#dock-area");
  area.append(
    dock.el,
    h(
      "div",
      { class: "dock-help" },
      h("p", { class: "eyebrow" }, "Voice commands"),
      h(
        "ul",
        { class: "plain small" },
        [
          "Dictora next / back",
          "Dictora delete last",
          "Dictora read back",
          "Dictora confirm",
          "Dictora what did we give last time?",
        ].map((c) => h("li", {}, `“${c}”`)),
      ),
      h(
        "p",
        { class: "faint small" },
        h("kbd", {}, "F2"),
        " mic · ",
        h("kbd", {}, "Alt"),
        "+",
        h("kbd", {}, "→"),
        " next · ",
        h("kbd", {}, "Ctrl"),
        "+",
        h("kbd", {}, "Enter"),
        " confirm",
      ),
    ),
  );

  return {
    el: dock.el,
    setState: dock.setState,
    setLevel: dock.setLevel,
    /** The line under the mic button: what it heard, or what it is doing. */
    setSub(text: string): void {
      const el = dock.el.querySelector(".mic-sub");
      if (el) el.textContent = text;
    },
    /** What a tap on the mic button does on this step. */
    label(stage: Stage): string {
      switch (stage) {
        case "consent":
          return "Tap to ask the patient";
        case "talk":
          return `Tap to record the conversation (${languageName(opts.lang())})`;
        case "diagnose":
          return "Tap to dictate findings and diagnosis";
        case "plan":
          return "Tap to dictate the plan";
        case "review":
          return "Tap to dictate medicines";
        default:
          return "";
      }
    },
    /**
     * Hidden on the Send step; elsewhere it says which language the mic listens in. The step is on the dock's
     * box too: on a tablet the consent step keeps the dock below the card instead of over it (BUG-165).
     */
    render(s: State): void {
      area.dataset["stage"] = s.stage;
      dock.el.hidden = s.stage === "done";
      dock.setLangLabel(
        s.stage === "talk" || s.stage === "consent"
          ? `Patient language: ${languageName(s.patient.preferredLanguage)}`
          : s.stage === "done"
            ? null
            : "Dictation → English record",
      );
    },
  };
}

export type Dock = ReturnType<typeof createDock>;
