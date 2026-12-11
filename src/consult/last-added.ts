import type { ConsultationNote } from "../../shared/schemas/note.ts";
import type { Stage } from "./stages.ts";

export type Section =
  "qa" | "exam" | "diagnosis" | "rx" | "investigations" | "nursing" | "advice" | "followUp" | "referral";

/** The sections "Dictora delete last" may touch on each tab: never a medicine from Diagnosis (BUG-035). */
export const TAB_SECTIONS: Partial<Record<Stage, Section[]>> = {
  talk: ["qa"],
  diagnose: ["diagnosis", "exam"],
  plan: ["investigations", "nursing", "advice", "followUp", "referral"],
  review: ["rx"],
};

export type Item = { section: Section; id: string; label: string };

export function itemsIn(note: ConsultationNote, section: Section): Item[] {
  const p = note.plan;
  const list: { id: string; label: string }[] =
    section === "qa"
      ? note.qa.map((x) => ({ id: x.id, label: x.question }))
      : section === "exam"
        ? note.findings.exam.map((x) => ({ id: x.id, label: x.finding }))
        : section === "diagnosis"
          ? note.diagnosis.map((x) => ({ id: x.id, label: x.text }))
          : section === "rx"
            ? p.rx.map((x) => ({ id: x.id, label: x.generic ?? x.drugSpoken }))
            : section === "investigations"
              ? p.investigations.map((x) => ({ id: x.id, label: x.name }))
              : section === "nursing"
                ? p.nursing.map((x) => ({ id: x.id, label: x.details }))
                : section === "advice"
                  ? p.advice.map((x) => ({ id: x.id, label: x.text }))
                  : section === "followUp"
                    ? p.followUp
                      ? [{ id: p.followUp.id, label: "Follow-up" }]
                      : []
                    : p.referral
                      ? [{ id: p.referral.id, label: `Referral to ${p.referral.to}` }]
                      : [];
  return list.map((x) => ({ section, ...x }));
}

/** Remembers the order in which items were filed, so "delete last" removes the newest one on the tab. */
export function createAddedLog(max = 500) {
  const log: { section: string; id: string }[] = [];
  return {
    push(section: string, id: string): void {
      log.push({ section, id });
      if (log.length > max) log.shift();
    },
    /** The newest item on these sections that still exists; else the last one in the note. */
    lastIn(sections: readonly Section[], note: ConsultationNote): Item | null {
      for (let i = log.length - 1; i >= 0; i--) {
        const e = log[i]!;
        const section = sections.find((s) => s === e.section);
        if (!section) continue;
        const item = itemsIn(note, section).find((x) => x.id === e.id);
        if (item) return item;
      }
      for (const section of sections) {
        const last = itemsIn(note, section).at(-1);
        if (last) return last;
      }
      return null;
    },
  };
}

export type AddedLog = ReturnType<typeof createAddedLog>;
