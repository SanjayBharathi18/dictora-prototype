import { toast } from "../lib/toast.ts";
import { isDictationStage, type DictationBoxes } from "./dictation.ts";
import type { Dock } from "./dock.ts";
import { stepTo, type Stage } from "./stages.ts";
import type { Store } from "./store.ts";
import type { Voice } from "./voice.ts";

/**
 * Moves between the steps. A move follows the step rules in stages.ts, ends what was listening or
 * reading on the step it leaves, and puts the cursor in the new step's dictation box.
 */
export function createNavigation(deps: {
  store: Store;
  dock: Dock;
  boxes: DictationBoxes;
  voice: Pick<Voice, "micOpen" | "stopMic">;
  readBack: { active: () => boolean; cancel: () => void };
  consent: { cancel: () => void };
}) {
  const { store, dock, boxes, voice, readBack, consent } = deps;

  function goto(target: Stage): void {
    const s = store.get();
    const { stage, endsReadBack } = stepTo(target, { locked: s.locked, consent: s.visit.consent });
    if (endsReadBack) readBack.cancel();
    // Leaving a tab ends what was listening there, so the dock never says idle over an open mic.
    if (stage !== "consent") consent.cancel();
    if (voice.micOpen()) voice.stopMic();
    store.set({ stage, ui: { ...s.ui, editing: null } });
    if (!(readBack.active() && stage === "review"))
      dock.setState(
        s.visit.consent?.given === false && stage === "talk" ? "blocked" : "idle",
        dock.label(stage),
        "",
      );
    if (isDictationStage(stage)) setTimeout(() => boxes[stage].focus(), 50);
  }

  /**
   * Patient consent is missing for a conversation step (the speech service answers 409 consent_required too):
   * say so and open the consent card.
   */
  function needConsent(): void {
    toast("Consent first. Ask the patient before recording the conversation.", { tone: "warn" });
    goto("consent");
  }

  return { goto, needConsent };
}
