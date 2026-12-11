import { toast } from "../lib/toast.ts";
import { rxDisplayName } from "../../shared/clinical/readback.ts";
import { parsePlan } from "../../shared/parse/plan-router.ts";
import { frequencyFromPattern, patternFromFrequency } from "../../shared/parse/rx-line.ts";
import type { ConsultationNote, RxItem } from "../../shared/schemas/note.ts";
import type { Audit } from "./audit.ts";
import { itemsIn, type Section } from "./last-added.ts";
import type { Store } from "./store.ts";

/**
 * The doctor's own changes to the note: a prescription cell, a diagnosis, a deleted item, and one step
 * of undo. Each edit is audited, and a confirmed note takes none of them (BUG-028).
 */
export function createEdits(deps: { store: Store; audit: Audit }) {
  const { store, audit } = deps;
  let undoSnapshot: ConsultationNote | null = null;

  /** A confirmed note is final: every edit path checks this first and says why (BUG-028). */
  function editable(): boolean {
    if (!store.get().locked) return true;
    toast("This consultation is confirmed, so the record can't change.", { tone: "warn" });
    return false;
  }

  function mutate(fn: (n: ConsultationNote) => void, opts: { snapshot?: boolean } = {}): void {
    if (!editable()) return;
    const before = store.get().note;
    const n = structuredClone(before);
    fn(n);
    if (opts.snapshot) undoSnapshot = before;
    store.setNote(n);
  }

  function undo(): void {
    if (!editable()) return;
    if (!undoSnapshot) {
      toast("Nothing to undo.");
      return;
    }
    const snap = undoSnapshot;
    undoSnapshot = null;
    store.setNote(snap);
    toast("Undone.");
  }

  function deleteItem(section: string, id: string): void {
    if (!editable()) return;
    const found = itemsIn(store.get().note, section as Section).find((x) => x.id === id);
    let label = found?.label ?? "item";
    mutate(
      (n) => {
        if (section === "rx")
          label = rxDisplayName(
            n.plan.rx.find((r) => r.id === id) ?? { generic: "medicine", drugSpoken: "medicine" },
          );
        removeItem(n, section, id);
      },
      { snapshot: true },
    );
    audit("delete", { section });
    toast(`Deleted: ${label}`, { action: { label: "Undo", run: () => undo() } });
  }

  /** `aiFilled`: the item came from the live AI. Rules, demo and intake items are not AI output (BUG-118). */
  function auditEdit(aiFilled: boolean, field: string): void {
    audit("edit", { field, aiFilled });
  }

  /** A changed cell makes the row the doctor's, and it is read back again. */
  function editRx(id: string, field: string, value: string): void {
    const v = value.trim();
    mutate((n) => {
      const rx = n.plan.rx.find((r) => r.id === id);
      if (!rx) return;
      const aiFilled = rx.provenance === "ai";
      const before = JSON.stringify(rx);
      setRxField(rx, field, v);
      if (JSON.stringify(rx) !== before) {
        rx.provenance = "doctor";
        rx.readBack = "pending";
        auditEdit(aiFilled, field);
      }
    });
    store.ui({ editing: null });
  }

  function editDiagnosis(id: string, value: string): void {
    const v = value.trim();
    mutate((n) => {
      const d = n.diagnosis.find((x) => x.id === id);
      if (d && v && v !== d.text) {
        auditEdit(d.provenance === "ai", "diagnosis");
        d.text = v;
        d.provenance = "doctor";
      }
    });
    store.ui({ editing: null });
  }

  return {
    editable,
    mutate,
    undo,
    deleteItem,
    auditEdit,
    editRx,
    editDiagnosis,
    /** The note as it was before a filing, so Undo takes the whole filing back. */
    rememberUndo(note: ConsultationNote): void {
      undoSnapshot = note;
    },
  };
}

export type Edits = ReturnType<typeof createEdits>;

/** Takes an item out of the note. Follow-up and referral are single, so they are cleared. */
export function removeItem(n: ConsultationNote, section: string, id: string): void {
  if (section === "rx") n.plan.rx = n.plan.rx.filter((r) => r.id !== id);
  else if (section === "investigations")
    n.plan.investigations = n.plan.investigations.filter((r) => r.id !== id);
  else if (section === "nursing") n.plan.nursing = n.plan.nursing.filter((r) => r.id !== id);
  else if (section === "advice") n.plan.advice = n.plan.advice.filter((r) => r.id !== id);
  else if (section === "followUp") n.plan.followUp = null;
  else if (section === "referral") n.plan.referral = null;
  else if (section === "qa") n.qa = n.qa.filter((r) => r.id !== id);
  else if (section === "exam") n.findings.exam = n.findings.exam.filter((r) => r.id !== id);
  else if (section === "diagnosis") n.diagnosis = n.diagnosis.filter((r) => r.id !== id);
}

/**
 * Sets one prescription cell from what the doctor typed or dictated (already trimmed). The pattern
 * takes "1-0-1" or a frequency ("BD", "twice a day"); timing and duration take plain words. An empty
 * value clears the cell.
 */
export function setRxField(rx: RxItem, field: string, v: string): void {
  if (field === "strength") rx.strength = v || null;
  else if (field === "dose") rx.dose = v || null;
  else if (field === "pattern") {
    const pm = /^([0-2½])\s*-\s*([0-2½])\s*-\s*([0-2½])(?:\s*-\s*([0-2½]))?$/.exec(v);
    if (pm) {
      rx.pattern = pm.slice(1).filter(Boolean).join("-");
      rx.frequency = frequencyFromPattern(rx.pattern);
    } else if (v) {
      const f = v.toUpperCase().replace(/[^A-Z0-9]/g, "") as RxItem["frequency"];
      const parsed = parsePlan(`${rxDisplayName(rx)} ${v}`).rx[0];
      rx.frequency =
        parsed?.frequency ??
        (["OD", "BD", "TDS", "QID", "HS", "SOS", "STAT"].includes(f ?? "") ? f : rx.frequency);
      rx.pattern = parsed?.pattern ?? patternFromFrequency(rx.frequency);
    } else {
      rx.frequency = null;
      rx.pattern = null;
    }
  } else if (field === "timing") {
    const t = v.toLowerCase();
    rx.timing = /after/.test(t)
      ? "after_food"
      : /before/.test(t)
        ? "before_food"
        : /empty|khali/.test(t)
          ? "empty_stomach"
          : /with/.test(t)
            ? "with_food"
            : /bed|night/.test(t)
              ? "bedtime"
              : t
                ? "any"
                : null;
  } else if (field === "duration") {
    const m = /(\d+(?:\.\d+)?)\s*(d|day|days|w|wk|week|weeks|m|month|months)?/i.exec(v);
    if (m) {
      rx.durationValue = Number(m[1]);
      const u = (m[2] ?? "days").toLowerCase();
      rx.durationUnit = u.startsWith("w") ? "weeks" : u.startsWith("m") ? "months" : "days";
    } else {
      rx.durationValue = null;
      rx.durationUnit = null;
    }
  }
}
