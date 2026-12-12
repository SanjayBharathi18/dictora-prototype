import { toast } from "../lib/toast.ts";
import type { LastVisit } from "../../shared/schemas/api.ts";
import type { RxItem } from "../../shared/schemas/note.ts";
import type { Edits } from "./edits.ts";
import type { AddedLog } from "./last-added.ts";
import type { Stage } from "./stages.ts";
import type { Store } from "./store.ts";
import type { Voice } from "./voice.ts";

/** The patient's last visit: read out on request, and its prescription copied in as drafts. */
export function createLastVisit(deps: {
  store: Store;
  edits: Pick<Edits, "mutate" | "undo">;
  addedLog: AddedLog;
  voice: Pick<Voice, "speakOut">;
  goto: (stage: Stage) => void;
}) {
  const { store, edits, addedLog, voice, goto } = deps;

  async function read(): Promise<void> {
    const text = lastVisitText(store.get().lastVisit);
    toast(text, { ms: 8000 });
    await voice.speakOut(text, "en-IN");
  }

  /** Each copied medicine is a draft that is read back like any other. */
  function repeatRx(): void {
    const lv = store.get().lastVisit;
    if (!lv?.rxItems.length) {
      toast("No previous prescription to repeat.");
      return;
    }
    edits.mutate(
      (n) => {
        for (const rx of repeatedRx(n.plan.rx, lv.rxItems as RxItem[], () => crypto.randomUUID())) {
          addedLog.push("rx", rx.id);
          n.plan.rx.push(rx);
        }
      },
      { snapshot: true },
    );
    goto("review");
    toast("Copied the last prescription as drafts — each one will be read back.", {
      action: { label: "Undo", run: () => edits.undo() },
    });
  }

  return { read, repeatRx };
}

/** What "Dictora, what did we give last time?" says. */
export function lastVisitText(lv: LastVisit | null): string {
  return lv
    ? `Last visit on ${new Date(lv.date).toDateString()}. Diagnosis: ${lv.diagnosis.join(", ") || "not recorded"}. Medicines: ${lv.rx.join("; ")}.`
    : "This is the patient's first visit.";
}

/** The last visit's medicines as new pending drafts, leaving out any drug already on this prescription. */
export function repeatedRx(current: RxItem[], last: RxItem[], newId: () => string): RxItem[] {
  const added: RxItem[] = [];
  for (const item of last) {
    if ([...current, ...added].some((r) => r.formularyId && r.formularyId === item.formularyId)) continue;
    added.push({
      ...item,
      id: newId(),
      provenance: "ai",
      readBack: "pending",
      overrides: [],
      flags: [],
    });
  }
  return added;
}
