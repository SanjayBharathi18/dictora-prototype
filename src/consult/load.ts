import { api } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { getCount, setPref } from "../lib/prefs.ts";
import type { SegmentOut, Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";
import { firstStage } from "./stages.ts";
import type { Loaded, Segment, State, Store } from "./store.ts";

/** Loads the visit, and starts it if the patient was waiting. A failure shows the boot card. */
export async function openVisit(visitId: string): Promise<Loaded> {
  const loaded = await boot(() => api<Loaded>("GET", `/visits/${visitId}`));
  if (loaded.visit.status !== "waiting") return loaded;
  const visit = await boot(() => api<Visit>("POST", `/visits/${visitId}/start`));
  return { ...loaded, visit };
}

/*
 * The transcript survives a reload: the stored lines come back, and lines already written
 * up stay written up. That count is kept per visit on this device. Without it, every line counts as
 * written up once the note has conversation or Q&A items, so nothing is written up twice.
 */
const writtenUpKey = (visitId: string) => `talkWrittenUp.${visitId}`;

export async function restoreTranscript(
  visitId: string,
  note: ConsultationNote,
): Promise<{ segments: Segment[]; processedSegments: number }> {
  const restored = await api<{ segments: SegmentOut[] }>("GET", `/visits/${visitId}/segments`).then(
    (r) => r.segments,
    () => [] as SegmentOut[], // the page still works; the transcript starts empty
  );
  return {
    segments: restored.map((x) => ({
      speaker: x.speaker,
      ...(x.label ? { label: x.label } : {}),
      lang: x.lang,
      text: x.text,
      ...(x.english ? { english: x.english } : {}),
      at: x.at,
      source: x.source,
    })),
    processedSegments: writtenUpCount(getCount(writtenUpKey(visitId)), restored.length, note),
  };
}

/** How many of the `total` restored lines are written up already. */
export function writtenUpCount(
  saved: number | null,
  total: number,
  note: Pick<ConsultationNote, "conversation" | "qa">,
): number {
  if (saved !== null) return Math.min(saved, total);
  return note.conversation.length || note.qa.length ? total : 0;
}

/** Keeps the written-up count on this device whenever it changes, for the next load of the visit. */
export function keepWrittenUp(store: Store, visitId: string): void {
  let saved = store.get().processedSegments;
  store.subscribe((s) => {
    if (s.processedSegments === saved) return;
    saved = s.processedSegments;
    setPref(writtenUpKey(visitId), String(saved)); // storage blocked: a reload falls back to the note
  });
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
