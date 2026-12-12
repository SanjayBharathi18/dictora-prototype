import { stopSpeaking } from "../voice/speak.ts";
import type { CommandIntent } from "../../shared/parse/commands.ts";
import type { Store } from "./store.ts";
import type { Voice } from "./voice.ts";

type KeyAction = "mic" | "next" | "back" | "confirm" | "undo" | "stop" | "patient-speaks";

/**
 * What a key does on the consult page, or null. Ctrl+Z (or Cmd+Z) undoes the last note change only
 * outside a text field, where it belongs to the field.
 */
export function keyAction(
  e: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">,
  inTextField: boolean,
): KeyAction | null {
  if (e.key === "F2") return "mic";
  if (e.altKey && e.key === "ArrowRight") return "next";
  if (e.altKey && e.key === "ArrowLeft") return "back";
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") return "confirm";
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !inTextField) return "undo";
  if (e.key === "Escape") return "stop";
  if (e.key === "Shift") return "patient-speaks";
  return null;
}

/**
 * The consult keys: F2 mic, Alt+→ / Alt+← next and back, Ctrl+Enter confirm, Ctrl+Z undo, Esc stops
 * everything, and Shift held while the conversation is recorded marks the patient speaking. An open
 * dialog has the keyboard (BUG-059).
 */
export function bindShortcuts(deps: {
  store: Store;
  voice: Pick<Voice, "micOpen" | "stopMic">;
  micToggle: () => Promise<void>;
  runCommand: (cmd: CommandIntent) => Promise<void>;
  confirm: () => Promise<boolean>;
  undo: () => void;
  cancelConsent: () => void;
  cancelReadBack: () => void;
}): void {
  const { store, voice } = deps;
  const recordingTalk = () => store.get().stage === "talk" && voice.micOpen();
  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]")) return; // a dialog has the keyboard (BUG-059)
    const inTextField = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
    switch (keyAction(e, inTextField)) {
      case "mic":
        e.preventDefault();
        void deps.micToggle();
        break;
      case "next":
        e.preventDefault();
        void deps.runCommand({ intent: "next" });
        break;
      case "back":
        e.preventDefault();
        void deps.runCommand({ intent: "back" });
        break;
      case "confirm":
        e.preventDefault();
        void deps.confirm();
        break;
      case "undo":
        e.preventDefault();
        deps.undo();
        break;
      case "stop":
        // Esc stops everything: the consent question, the read-back (not just its sentence), the mic
        // and all speech (BUG-031).
        deps.cancelConsent();
        deps.cancelReadBack();
        voice.stopMic();
        stopSpeaking();
        break;
      case "patient-speaks":
        if (recordingTalk()) store.set({ speaker: "patient" });
        break;
    }
  });
  document.addEventListener("keyup", (e) => {
    if (e.key === "Shift" && recordingTalk()) store.set({ speaker: "unknown" });
  });
}
