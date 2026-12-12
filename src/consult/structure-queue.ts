import type { ConsultationNote } from "../../shared/schemas/note.ts";

/**
 * Dictations are sent at once but applied in the order they were given (BUG-020). Each result is
 * applied to the note as it is when the result arrives, never to a copy taken before the call, so
 * edits, deletes, read-back ticks and other dictations made meanwhile are kept.
 */
export function createStructureQueue() {
  let last: Promise<unknown> = Promise.resolve();
  return {
    /**
     * Waits for every earlier job to be applied, then calls `apply` with this request's result, or
     * `fail` with its error. Resolves true when the result was applied.
     */
    run<T>(request: Promise<T>, apply: (result: T) => void, fail: (err: unknown) => void): Promise<boolean> {
      const settled = request.then(
        (value) => ({ ok: true as const, value }),
        (err: unknown) => ({ ok: false as const, err }),
      );
      const done = last.then(async () => {
        const r = await settled;
        try {
          if (r.ok) {
            apply(r.value);
            return true;
          }
          fail(r.err);
        } catch (err) {
          fail(err);
        }
        return false;
      });
      last = done.catch(() => undefined);
      return done;
    },
  };
}

/** The note without the items whose ids are given: the quick drafts of one dictation. */
export function removeIds(note: ConsultationNote, ids: ReadonlySet<string>): ConsultationNote {
  if (!ids.size) return note;
  const keep = <T extends { id: string }>(list: T[]) => list.filter((x) => !ids.has(x.id));
  return {
    ...note,
    conversation: keep(note.conversation),
    qa: keep(note.qa),
    findings: { ...note.findings, exam: keep(note.findings.exam) },
    diagnosis: keep(note.diagnosis),
    plan: {
      ...note.plan,
      rx: keep(note.plan.rx),
      investigations: keep(note.plan.investigations),
      nursing: keep(note.plan.nursing),
      advice: keep(note.plan.advice),
      followUp: note.plan.followUp && ids.has(note.plan.followUp.id) ? null : note.plan.followUp,
      referral: note.plan.referral && ids.has(note.plan.referral.id) ? null : note.plan.referral,
    },
  };
}

/**
 * Splits a transcript into requests of at most `max` characters, whole lines only: the server takes
 * 20,000 at most (BUG-021). `end` is how many lines are written up once that window is done.
 */
export function transcriptWindows(blocks: string[], max = 15_000): { text: string; end: number }[] {
  const out: { text: string; end: number }[] = [];
  let cur: string[] = [];
  let len = 0;
  blocks.forEach((block, i) => {
    for (const piece of splitLong(block, max)) {
      if (cur.length && len + 1 + piece.length > max) {
        out.push({ text: cur.join("\n"), end: i });
        cur = [];
        len = 0;
      }
      len += (cur.length ? 1 : 0) + piece.length;
      cur.push(piece);
    }
  });
  if (cur.length) out.push({ text: cur.join("\n"), end: blocks.length });
  return out;
}

/** A single line longer than `max` (a long paste) is cut at spaces. */
function splitLong(block: string, max: number): string[] {
  if (block.length <= max) return [block];
  const out: string[] = [];
  let rest = block;
  while (rest.length > max) {
    const cut = rest.lastIndexOf(" ", max);
    const at = cut > max / 2 ? cut : max;
    out.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}
