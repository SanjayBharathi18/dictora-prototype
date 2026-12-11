import { $ } from "../lib/dom.ts";
import { createDictationBox, type DictationBox, type DictationSource } from "../voice/dictation-box.ts";
import type { Stage } from "./stages.ts";

const DICTATION_STAGES = ["diagnose", "plan", "review"] as const;
/** A step whose dictation box files what is said into the note. */
export type DictStage = (typeof DICTATION_STAGES)[number];
export type DictationBoxes = Record<DictStage | "talk", DictationBox>;

export function isDictationStage(stage: Stage): stage is DictStage {
  return (DICTATION_STAGES as readonly string[]).includes(stage);
}

/**
 * The four dictation boxes, one per step, placed in the page. Each takes Wispr Flow text, typing or the
 * in-app mic (hard rule 6); the Q&A box adds conversation lines, the others file into the note.
 */
export function createDictationBoxes(on: {
  talk: (text: string, source: DictationSource) => void;
  dictate: (stage: DictStage, text: string, source: DictationSource) => Promise<void>;
}): DictationBoxes {
  const boxes: DictationBoxes = {
    talk: createDictationBox({
      id: "talk-box",
      label: "Type or dictate conversation lines",
      placeholder: "Conversation fallback: dictate with Wispr Flow (Hinglish) — or use the mic",
      onSubmit: (t, src) => on.talk(t, src),
    }),
    diagnose: createDictationBox({
      id: "dx-box",
      label: "Dictate findings and diagnosis",
      placeholder:
        "Speak: BP 140 by 90, pulse 88, throat congested. Acute pharyngitis. Rule out strep throat.",
      onSubmit: (t, src) => on.dictate("diagnose", t, src),
    }),
    plan: createDictationBox({
      id: "plan-box",
      label: "Dictate the plan",
      placeholder: "Speak: Get CBC and throat swab. Warm saline gargles. Review after 5 days.",
      onSubmit: (t, src) => on.dictate("plan", t, src),
    }),
    review: createDictationBox({
      id: "rx-box",
      label: "Dictate medicines",
      placeholder: "Speak: Paracetamol 650 one tablet twice daily after food for 5 days…",
      onSubmit: (t, src) => on.dictate("review", t, src),
    }),
  };
  $("#talk-dictation").append(boxes.talk.el);
  $("#diagnose-dictation").append(boxes.diagnose.el);
  $("#plan-dictation").append(boxes.plan.el);
  $("#rx-dictation").append(boxes.review.el);
  return boxes;
}
