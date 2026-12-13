import { $, h, icon } from "../lib/dom.ts";
import { createMicDock, type MicState } from "../voice/mic-dock.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { Stage } from "./stages.ts";
import type { State } from "./store.ts";

/** The voice commands and keys, one tap away instead of always on screen. */
const COMMANDS = [
  "next, back",
  "delete last",
  "read back",
  "confirm",
  "what did we give last time?",
  "same medicines",
];
const KEYS: [string[], string][] = [
  [["F2"], "Mic on or off (a foot pedal can send F2)"],
  [["Alt", "→"], "Next step (Alt + ← goes back)"],
  [["Ctrl", "Enter"], "Confirm"],
  [["Ctrl", "Z"], "Undo the last change"],
  [["Esc"], "Stop the mic, the read-back and speech"],
  [["Shift"], "Hold while the patient speaks (recording)"],
  [["Ctrl", "Win"], "Wispr Flow in any box (Mac: Fn)"],
];

function keysHelp(): { button: HTMLElement; popover: HTMLElement } {
  const popover = h(
    "div",
    { id: "voice-help", class: "voice-help", popover: "auto", "aria-label": "Voice commands and keys" },
    h("h2", {}, "Voice commands"),
    h("p", { class: "why" }, "Start with “Dictora”, then say:"),
    h(
      "ul",
      { class: "say" },
      COMMANDS.map((c) => h("li", {}, c)),
    ),
    h("h2", {}, "Keys"),
    h(
      "dl",
      { class: "keys" },
      KEYS.flatMap(([keys, what]) => [
        h(
          "dt",
          {},
          keys.flatMap((k, i) => [i ? " + " : null, h("kbd", {}, k)]),
        ),
        h("dd", {}, what),
      ]),
    ),
  );
  const button = h(
    "button",
    {
      class: "icon-btn keys-btn",
      type: "button",
      popovertarget: "voice-help",
      "aria-label": "Voice commands and keys",
      title: "Voice commands and keys",
    },
    icon("keyboard"),
  );
  return { button, popover };
}

/**
 * The dock at the foot of the conversation: the mic, what a tap does on this step and what
 * the mic is doing now, the wave, and the voice commands and keys one tap away. A signed note has nothing more to
 * dictate, and a patient who said no is never recorded: there the mic rests.
 */
export function createDock(opts: { onToggle: () => void; locked: () => boolean; declined: () => boolean }) {
  const dock = createMicDock({ onToggle: opts.onToggle });
  const area = $("#dock-area");
  const help = keysHelp();
  area.append(dock.el, help.button);
  document.body.append(help.popover);
  let stage: Stage = "consent";
  const rests = () => opts.locked() || (stage === "talk" && opts.declined());

  return {
    el: area,
    setState(state: MicState, text?: string, sub?: string): void {
      dock.setState(state === "idle" && rests() ? "blocked" : state, text, sub);
    },
    setLevel: dock.setLevel,
    /** The line under the label: what it heard, or what it is doing. */
    setSub: dock.setSub,
    /** What a tap on the mic button does on this step. */
    label(stage: Stage): string {
      if (opts.locked()) return "Signed. The note is locked";
      switch (stage) {
        case "consent":
          return "Tap to ask aloud";
        case "talk":
          return opts.declined() ? "Recording is off for this patient" : "Tap to record";
        case "diagnose":
          return "Tap to dictate findings";
        case "plan":
          return "Tap to dictate the plan";
        case "review":
          return "Tap to dictate medicines";
        default:
          return "";
      }
    },
    /** Which language the mic listens in on this step, under the label. */
    render(s: State): void {
      stage = s.stage;
      area.dataset["stage"] = s.stage;
      dock.setLangLabel(
        s.locked
          ? null
          : rests()
            ? "Type or dictate your notes in the box"
            : s.stage === "talk" || s.stage === "consent"
              ? `${languageName(s.patient.preferredLanguage)} and English`
              : "Written in English",
      );
    },
  };
}

export type Dock = ReturnType<typeof createDock>;
