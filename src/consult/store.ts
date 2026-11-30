import { api, ApiErr } from "../lib/api.ts";
import type { AppConfig, LastVisit, Patient, Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";
import { refreshFlags } from "../../shared/clinical/stage-patch.ts";

export type Stage = "consent" | "talk" | "diagnose" | "plan" | "review" | "done";
/** The tabs. Consent is a gate shown inside the Q&A step; "done" is the Send step. */
export const STAGES: { id: Stage; label: string }[] = [
  { id: "talk", label: "Q&A" },
  { id: "diagnose", label: "Diagnosis" },
  { id: "plan", label: "Plan" },
  { id: "review", label: "Prescription" },
];

export type Segment = {
  speaker: "doctor" | "patient" | "unknown";
  lang: string;
  text: string;
  /** English meaning from the speech service (absent when spoken in English or typed). */
  english?: string;
  at: string;
  source: string;
};

export type Ui = {
  editing: { id: string; field: string } | null;
  readingId: string | null;
  readText: string | null;
  blocking: { itemId: string; message: string; kind: string; field: string | null }[];
  highlight: Set<string>;
  busy: string | null;
  instructions: { lang: string; text: string } | null;
  shareUrl: string | null;
  /** Text sent to the patient's phone (patient language + English schedule). */
  message: string | null;
  /** Confirmation shown after a send action. */
  sent: string | null;
};

export type State = {
  cfg: AppConfig;
  visit: Visit;
  patient: Patient;
  lastVisit: LastVisit | null;
  note: ConsultationNote;
  version: number;
  locked: boolean;
  stage: Stage;
  segments: Segment[];
  processedSegments: number;
  speaker: "unknown" | "doctor" | "patient";
  ui: Ui;
};

export function createStore(initial: State) {
  let state = initial;
  const subs = new Set<(s: State) => void>();
  let saveTimer: number | undefined;
  let saving: Promise<void> = Promise.resolve();
  let dirty = false;

  const emit = () => subs.forEach((f) => f(state));

  async function doSave(): Promise<void> {
    if (!dirty || state.locked) return;
    dirty = false;
    try {
      const r = await api<{ version: number }>("PUT", `/visits/${state.visit.id}/note`, {
        note: state.note,
        version: state.version,
      });
      state = { ...state, version: r.version };
    } catch (err) {
      if (
        err instanceof ApiErr &&
        err.code === "version_conflict" &&
        typeof err.data["version"] === "number"
      ) {
        state = { ...state, version: err.data["version"] as number };
        dirty = true;
        await doSave();
      } else {
        dirty = true;
        throw err;
      }
    }
  }

  return {
    get: () => state,
    subscribe(fn: (s: State) => void) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    set(patch: Partial<State>) {
      state = { ...state, ...patch };
      emit();
    },
    ui(patch: Partial<Ui>) {
      state = { ...state, ui: { ...state.ui, ...patch } };
      emit();
    },
    setNote(note: ConsultationNote, opts: { save?: boolean } = {}) {
      state = { ...state, note: refreshFlags(note, { allergies: state.patient.allergies }) };
      emit();
      if (opts.save !== false) {
        dirty = true;
        clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          saving = saving.then(doSave).catch(() => undefined);
        }, 800);
      }
    },
    async saveNow(): Promise<void> {
      clearTimeout(saveTimer);
      await saving;
      saving = doSave();
      await saving;
    },
  };
}

export type Store = ReturnType<typeof createStore>;
