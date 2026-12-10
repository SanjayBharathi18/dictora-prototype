import type { ConsultationNote } from "../../shared/schemas/note.ts";

/**
 * Three-way merge of the note after a version conflict (BUG-024). `base` is the last note the
 * server acknowledged, `local` is this screen's note, `server` is what another tab saved since.
 * Lists merge item by item (by id); single fields merge as a whole:
 *   - a change on one side only wins;
 *   - local additions and server additions are both kept;
 *   - when both sides changed the same thing, the server version wins and it is counted as a clash
 *     so the doctor can be told.
 */
export function mergeNotes(
  base: ConsultationNote,
  local: ConsultationNote,
  server: ConsultationNote,
): { note: ConsultationNote; clashes: number } {
  let clashes = 0;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  // Flags are recomputed from the whole list on every change, so they are not an edit.
  const sameItem = (a: unknown, b: unknown) =>
    same({ ...(a as object), flags: undefined }, { ...(b as object), flags: undefined });
  const field = <T>(b: T, l: T, s: T, eq: (x: T, y: T) => boolean = same): T => {
    const lChanged = !eq(l, b);
    const sChanged = !eq(s, b);
    if (lChanged && !sChanged) return l;
    if (lChanged && sChanged && !eq(l, s)) clashes++;
    return s;
  };
  const list = <T extends { id: string }>(b: T[], l: T[], s: T[]): T[] => {
    const byId = (xs: T[]) => new Map(xs.map((x) => [x.id, x]));
    const B = byId(b);
    const L = byId(l);
    const S = byId(s);
    const out: T[] = [];
    for (const item of s) {
      const was = B.get(item.id);
      const mine = L.get(item.id);
      if (!was)
        out.push(item); // added on the server
      else if (mine) out.push(field(was, mine, item, sameItem));
      else if (!sameItem(item, was)) {
        clashes++; // deleted here, changed there: keep the server's
        out.push(item);
      } // else: deleted here, untouched there → stays deleted
    }
    for (const item of l) {
      if (S.has(item.id)) continue;
      const was = B.get(item.id);
      if (!was)
        out.push(item); // added here
      else if (!sameItem(item, was)) clashes++; // changed here, deleted there: the server wins
    }
    return out;
  };
  const note: ConsultationNote = {
    ...server,
    chiefComplaint: field(base.chiefComplaint, local.chiefComplaint, server.chiefComplaint),
    conversation: list(base.conversation, local.conversation, server.conversation),
    qa: list(base.qa, local.qa, server.qa),
    findings: {
      vitals: field(base.findings.vitals, local.findings.vitals, server.findings.vitals),
      vitalsProvenance: field(
        base.findings.vitalsProvenance,
        local.findings.vitalsProvenance,
        server.findings.vitalsProvenance,
      ),
      exam: list(base.findings.exam, local.findings.exam, server.findings.exam),
      notes: field(base.findings.notes, local.findings.notes, server.findings.notes),
    },
    diagnosis: list(base.diagnosis, local.diagnosis, server.diagnosis),
    plan: {
      ...server.plan,
      rx: list(base.plan.rx, local.plan.rx, server.plan.rx),
      investigations: list(base.plan.investigations, local.plan.investigations, server.plan.investigations),
      nursing: list(base.plan.nursing, local.plan.nursing, server.plan.nursing),
      advice: list(base.plan.advice, local.plan.advice, server.plan.advice),
      followUp: field(base.plan.followUp, local.plan.followUp, server.plan.followUp),
      referral: field(base.plan.referral, local.plan.referral, server.plan.referral),
    },
    mentioned: field(base.mentioned, local.mentioned, server.mentioned),
    patientInstructions: field(
      base.patientInstructions,
      local.patientInstructions,
      server.patientInstructions,
    ),
    readBackSkipped: field(base.readBackSkipped, local.readBackSkipped, server.readBackSkipped),
  };
  return { note, clashes };
}
