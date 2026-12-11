import { api } from "../lib/api.ts";
import { askText } from "../lib/ask.ts";
import { toast } from "../lib/toast.ts";
import { normalizeRx, rxFlagKey } from "../../shared/clinical/enrich.ts";
import { matchDrugName } from "../../shared/clinical/match.ts";
import { rxDisplayName } from "../../shared/clinical/readback.ts";
import type { Patient } from "../../shared/schemas/api.ts";
import type { Flag, RxItem } from "../../shared/schemas/note.ts";
import type { Audit } from "./audit.ts";
import type { Edits } from "./edits.ts";
import type { Store } from "./store.ts";

/**
 * The doctor's answers to the safety flags on a prescription row (a sound-alike drug, a drug outside
 * the formulary, a missing field, an allergy), and allergies added from the rail.
 */
export function createSafety(deps: {
  store: Store;
  audit: Audit;
  edits: Pick<Edits, "mutate" | "auditEdit">;
}) {
  const { store, audit, edits } = deps;

  /** Overriding an allergy warning asks for the reason first; it goes to the audit log. */
  async function flagAction(rxId: string, flag: Flag, option: string): Promise<void> {
    let said = "";
    if (!fixesDrug(flag, option) && option === "override") {
      const rx = store.get().note.plan.rx.find((r) => r.id === rxId);
      const reason = await askText({
        title: "Override the allergy warning?",
        label: `Why is ${rx ? rxDisplayName(rx) : "this medicine"} safe for this patient?`,
        hint: "The reason is kept in the audit log with the record.",
        action: "Override",
        minLength: 3,
        tooShort: "Give a reason of at least 3 characters.",
        danger: true,
      });
      if (reason === null) return;
      said = reason;
    }
    edits.mutate((n) => {
      const rx = n.plan.rx.find((r) => r.id === rxId);
      if (!rx) return;
      const answered = answerFlag(rx, flag, option, said);
      if (answered === "drug") edits.auditEdit(rx.provenance === "ai", "drug");
      else if (answered === "override") audit("override", { kind: flag.kind, field: flag.field });
    });
  }

  async function addAllergy(allergy: string): Promise<void> {
    const s = store.get();
    const patient = await api<Patient>("PATCH", `/patients/${s.patient.id}`, {
      allergies: [...s.patient.allergies, allergy],
    });
    store.set({ patient });
    store.setNote(store.get().note);
    toast(`Added allergy: ${allergy}`, { tone: "danger" });
  }

  return { flagAction, addAllergy };
}

/** A sound-alike flag, or a drug outside the formulary, is answered with the drug meant ("keep" keeps it). */
export function fixesDrug(flag: Flag, option: string): boolean {
  return flag.kind === "sound_alike" || (flag.kind === "not_in_formulary" && option !== "keep");
}

/**
 * Applies the doctor's answer to one flag on the row. A drug answer moves the row to that formulary drug
 * and records that the doctor confirmed it; any other answer is kept as an override, with `reason` for
 * an allergy override. Returns what the audit log gets: the drug edit, the override, or nothing.
 */
export function answerFlag(
  rx: RxItem,
  flag: Flag,
  option: string,
  reason: string,
): "drug" | "override" | null {
  if (fixesDrug(flag, option)) {
    const hit = matchDrugName(option);
    let changed = false;
    if (hit && hit.entry.generic !== rx.generic) {
      rx.generic = hit.entry.generic;
      rx.formularyId = hit.entry.id;
      rx.brand = null;
      rx.drugSpoken = option;
      rx.readBack = "pending";
      rx.overrides = []; // overrides were given for the old drug (BUG-070)
      changed = true;
    }
    rx.overrides.push({
      kind: "sound_alike",
      field: "drug",
      reason: `Doctor confirmed ${rx.generic}`,
      value: rxFlagKey("sound_alike", "drug", rx),
    });
    if (flag.kind === "not_in_formulary" && hit) {
      const norm = normalizeRx({ ...rx, generic: hit.entry.generic, sourceText: rx.sourceText });
      rx.form ??= norm.form;
      rx.route ??= norm.route;
    }
    return changed ? "drug" : null;
  }
  rx.overrides.push({
    kind: flag.kind,
    field: flag.field,
    reason: option === "override" ? reason : option,
    value: flag.key ?? rxFlagKey(flag.kind, flag.field, rx),
  });
  if (flag.kind === "missing_field" && option === "as directed")
    rx.instructions = [rx.instructions, `${flag.field} as directed`].filter(Boolean).join("; ");
  return "override";
}
