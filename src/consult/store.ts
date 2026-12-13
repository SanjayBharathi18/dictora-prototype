import { api, ApiErr } from "../lib/api.ts";
import type { LastVisit, Patient, Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";
import { refreshFlags } from "../../shared/clinical/stage-patch.ts";
import { mergeNotes } from "./merge.ts";
import type { Stage } from "./stages.ts";

/** A visit as `GET /api/visits/:id` sends it. */
export type Loaded = {
  visit: Visit;
  patient: Patient;
  lastVisit: LastVisit | null;
  note: ConsultationNote;
  version: number;
  locked: boolean;
};

export type Segment = {
  /** "companion": someone with the patient (a parent, a spouse, an attendant), heard as a voice of their own. */
  speaker: "doctor" | "patient" | "companion" | "unknown";
  /** A companion's relation to the patient, as heard ("Father"). */
  label?: string;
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
  highlight: Set<string>;
  busy: string | null;
  instructions: { lang: string; text: string } | null;
  /** Why the patient instructions did not load; the card offers Retry. */
  instructionsError: string | null;
  shareUrl: string | null;
  /** Text sent to the patient's phone (patient language + English schedule). */
  message: string | null;
  /** Confirmation shown after a send action. */
  sent: string | null;
  /** Why the latest changes are not saved yet; shown until a save succeeds. */
  unsaved: string | null;
};

export type State = Loaded & {
  stage: Stage;
  segments: Segment[];
  processedSegments: number;
  speaker: "unknown" | "doctor" | "patient";
  ui: Ui;
};

export function createStore(initial: State, hooks: { notice?: (message: string) => void } = {}) {
  let state = initial;
  const subs = new Set<(s: State) => void>();
  let saveTimer: number | undefined;
  let retryTimer: number | undefined;
  let retryMs = 0;
  let saving: Promise<void> = Promise.resolve();
  let dirty = false;
  /** Times another tab's note was merged into this one. */
  let merges = 0;
  // The last note the server acknowledged: the common ancestor for a three-way merge.
  let base = initial.note;

  const emit = () => subs.forEach((f) => f(state));
  const setUnsaved = (unsaved: string | null) => {
    if (state.ui.unsaved === unsaved) return;
    state = { ...state, ui: { ...state.ui, unsaved } };
    emit();
  };
  const queueSave = () => {
    saving = saving.then(doSave).catch(() => undefined);
  };

  async function doSave(): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!dirty || state.locked) return;
      dirty = false;
      const sent = state.note;
      try {
        const r = await api<{ version: number }>("PUT", `/visits/${state.visit.id}/note`, {
          note: sent,
          version: state.version,
        });
        state = { ...state, version: r.version };
        base = sent;
        retryMs = 0;
        clearTimeout(retryTimer);
        setUnsaved(null);
        return;
      } catch (err) {
        dirty = true;
        // Another tab saved first, or confirmed the visit: merge instead of overwriting.
        if (err instanceof ApiErr && (err.code === "version_conflict" || err.code === "locked")) {
          try {
            await mergeWithServer();
          } catch (e) {
            retryLater(e);
            throw e;
          }
          continue;
        }
        retryLater(err);
        throw err;
      }
    }
    if (dirty) retryLater(new Error("the note keeps changing in another tab"));
  }

  async function mergeWithServer(): Promise<void> {
    const fresh = await api<Loaded>("GET", `/visits/${state.visit.id}`);
    merges++;
    if (fresh.locked) {
      dirty = false;
      base = fresh.note;
      state = { ...state, visit: fresh.visit, note: fresh.note, version: fresh.version, locked: true };
      emit();
      hooks.notice?.("This consultation was confirmed in another tab. Showing the confirmed record.");
      return;
    }
    const m = mergeNotes(base, state.note, fresh.note);
    base = fresh.note;
    state = {
      ...state,
      note: refreshFlags(m.note, { allergies: state.patient.allergies }),
      version: fresh.version,
    };
    emit();
    if (m.clashes)
      hooks.notice?.(
        `${m.clashes} item(s) were also changed in another tab. Kept that version: please check them.`,
      );
  }

  /** Autosave failed: say so and try again with backoff, 1 s up to 8 s. */
  function retryLater(err: unknown): void {
    const transient =
      !(err instanceof ApiErr) ||
      err.status === 0 ||
      err.status === 429 ||
      err.status >= 500 ||
      err.code === "bad_response";
    setUnsaved(
      transient
        ? "Not saved yet. Retrying; keep this page open."
        : `Not saved: ${err instanceof ApiErr ? err.message : "the server refused the change"}`,
    );
    if (!transient) return; // the next change tries again
    retryMs = Math.min(retryMs ? retryMs * 2 : 1000, 8000);
    clearTimeout(retryTimer);
    retryTimer = window.setTimeout(queueSave, retryMs);
  }

  // Leaving within 800 ms of an edit used to lose it. Hidden tab: save now. Page going
  // away: one last keepalive request (browsers cap those at 64 KB).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && dirty) {
      clearTimeout(saveTimer);
      queueSave();
    }
  });
  window.addEventListener("pagehide", () => {
    if (!dirty || state.locked) return;
    const body = JSON.stringify({ note: state.note, version: state.version });
    if (body.length > 63_000) return;
    try {
      void fetch(`/api/visits/${state.visit.id}/note`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      /* the page is closing */
    }
  });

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
      // A confirmed note never changes on screen: what is shown is what was printed.
      if (state.locked) return;
      state = { ...state, note: refreshFlags(note, { allergies: state.patient.allergies }) };
      emit();
      if (opts.save !== false) {
        dirty = true;
        clearTimeout(saveTimer);
        saveTimer = window.setTimeout(queueSave, 800);
      }
    },
    /**
     * Saves unsaved edits now. True when that merged in changes from another tab, which the doctor
     * has not seen yet.
     */
    async saveNow(): Promise<boolean> {
      const before = merges;
      clearTimeout(saveTimer);
      await saving;
      saving = doSave();
      await saving;
      return merges !== before;
    },
    /** Another tab changed the note after this tab's last save: show the merged note. */
    async refresh(): Promise<void> {
      clearTimeout(saveTimer);
      await saving;
      await mergeWithServer();
      if (dirty) queueSave();
    },
  };
}

export type Store = ReturnType<typeof createStore>;
