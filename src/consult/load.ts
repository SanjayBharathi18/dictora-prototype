import { api } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import type { Visit } from "../../shared/schemas/api.ts";
import { firstStage } from "./stages.ts";
import type { Loaded, Segment, State } from "./store.ts";

/** Loads the visit, and starts it if the patient was waiting. A failure shows the boot card (BUG-036). */
export async function openVisit(visitId: string): Promise<Loaded> {
  const loaded = await boot(() => api<Loaded>("GET", `/visits/${visitId}`));
  if (loaded.visit.status !== "waiting") return loaded;
  const visit = await boot(() => api<Visit>("POST", `/visits/${visitId}/start`));
  return { ...loaded, visit };
}

/** The page's first state: the visit at the step it opens at, with the transcript it already had. */
export function initialState(
  loaded: Loaded,
  transcript: { segments: Segment[]; processedSegments: number },
): State {
  return {
    ...loaded,
    stage: firstStage(loaded),
    segments: transcript.segments,
    processedSegments: transcript.processedSegments,
    speaker: "unknown",
    ui: {
      editing: null,
      readingId: null,
      readText: null,
      highlight: new Set(),
      busy: null,
      instructions: null,
      instructionsError: null,
      shareUrl: null,
      message: null,
      sent: null,
      unsaved: null,
    },
  };
}
