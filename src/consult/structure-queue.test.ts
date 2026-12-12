import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { emptyNote, type ConsultationNote } from "../../shared/schemas/note.ts";
import { parsePlan } from "../../shared/parse/plan-router.ts";
import { parseDiagnosis } from "../../shared/parse/diagnosis.ts";
import { applyPatch, toPatch, type StagePatch } from "../../shared/clinical/stage-patch.ts";
import { createStructureQueue, removeIds, transcriptWindows } from "./structure-queue.ts";

const ctx = { allergies: [] };

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const planPatch = (text: string, base: ConsultationNote) =>
  toPatch("plan", parsePlan(text), "ai", randomUUID, ctx, base);
const dxPatch = (text: string, base: ConsultationNote) =>
  toPatch("diagnosis", parseDiagnosis(text), "ai", randomUUID, ctx, base);

/** A tiny stand-in for the consult store: one note that every step reads and writes. */
function harness() {
  let note = emptyNote();
  const q = createStructureQueue();
  const applied: string[] = [];
  return {
    get note() {
      return note;
    },
    edit(fn: (n: ConsultationNote) => ConsultationNote) {
      note = fn(note);
    },
    /** Adds quick drafts now (as live mode does), then applies the result when it is this call's turn. */
    run(label: string, request: Promise<StagePatch>, quickText?: string) {
      const quick = new Set<string>();
      if (quickText) {
        const r = applyPatch(note, planPatch(quickText, note), ctx);
        r.added.forEach((a) => quick.add(a.id));
        note = r.note;
      }
      return q.run(
        request,
        (patch) => {
          note = applyPatch(removeIds(note, quick), patch, ctx).note;
          applied.push(label);
        },
        () => {
          note = removeIds(note, quick);
          applied.push(`${label}:failed`);
        },
      );
    },
    applied,
  };
}

test("BUG-020: two overlapping calls keep both results, applied in the order they were given", async () => {
  const h = harness();
  const a = deferred<StagePatch>();
  const b = deferred<StagePatch>();
  const ra = h.run("A", a.promise);
  const rb = h.run("B", b.promise);
  b.resolve(planPatch("Cetirizine 10 at night", emptyNote())); // B answers first
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(h.applied, [], "B waits for A");
  a.resolve(planPatch("Paracetamol 650 one tablet twice daily for 5 days", emptyNote()));
  assert.deepEqual(await Promise.all([ra, rb]), [true, true]);
  assert.deepEqual(h.applied, ["A", "B"]);
  assert.deepEqual(
    h.note.plan.rx.map((x) => x.generic),
    ["Paracetamol", "Cetirizine"],
  );
});

test("BUG-020: an edit made during a call survives the result", async () => {
  const h = harness();
  const a = deferred<StagePatch>();
  const ra = h.run("A", a.promise);
  // While the call runs, the doctor files a diagnosis and ticks nothing else.
  h.edit((n) => applyPatch(n, dxPatch("Acute pharyngitis", n), ctx).note);
  a.resolve(planPatch("Paracetamol 650 one tablet twice daily for 5 days", emptyNote()));
  assert.equal(await ra, true);
  assert.deepEqual(
    h.note.diagnosis.map((d) => d.text),
    ["Acute pharyngitis"],
  );
  assert.equal(h.note.plan.rx.length, 1);
});

test("BUG-020: an error removes only that call's quick drafts", async () => {
  const h = harness();
  const a = deferred<StagePatch>();
  const b = deferred<StagePatch>();
  const ra = h.run("A", a.promise, "Get CBC");
  const rb = h.run("B", b.promise, "Warm saline gargles");
  assert.equal(h.note.plan.investigations.length, 1);
  assert.equal(h.note.plan.advice.length, 1);
  a.reject(new Error("offline"));
  assert.equal(await ra, false);
  assert.equal(h.note.plan.investigations.length, 0, "A's draft is gone");
  assert.equal(h.note.plan.advice.length, 1, "B's draft is still there");
  b.resolve(planPatch("Warm saline gargles", emptyNote()));
  assert.equal(await rb, true);
  assert.equal(h.note.plan.advice.length, 1, "B's draft was replaced by B's result, not doubled");
  assert.equal(h.note.plan.advice[0]!.provenance, "ai");
  assert.deepEqual(h.applied, ["A:failed", "B"]);
});

test("removeIds clears follow-up and referral by id and leaves everything else", () => {
  const base = emptyNote();
  const r = applyPatch(base, planPatch("Get CBC. Review after 5 days. Refer to ENT for tonsils.", base), ctx);
  const fu = r.note.plan.followUp;
  assert.ok(fu, "the follow-up was parsed");
  const out = removeIds(r.note, new Set([fu.id]));
  assert.equal(out.plan.followUp, null);
  assert.equal(out.plan.investigations.length, r.note.plan.investigations.length);
  assert.equal(removeIds(r.note, new Set()), r.note);
});

test("BUG-021: long transcripts go in windows of whole lines under the server's limit", () => {
  const short = ["doctor (hi-IN): Bukhar hai?", "patient (hi-IN): Haan."];
  assert.deepEqual(transcriptWindows(short), [{ text: short.join("\n"), end: 2 }]);
  const line = (i: number) => `patient (hi-IN): ${"x".repeat(990)} ${i}`;
  const many = Array.from({ length: 40 }, (_, i) => line(i));
  const w = transcriptWindows(many);
  assert.ok(w.length >= 3);
  assert.ok(w.every((x) => x.text.length <= 15_000));
  assert.equal(w.map((x) => x.text).join("\n"), many.join("\n"), "nothing lost or reordered");
  assert.equal(w.at(-1)!.end, 40);
  assert.ok(w.every((x, i) => i === 0 || x.end > w[i - 1]!.end));
  const huge = transcriptWindows([`patient (hi-IN): ${"word ".repeat(7000)}`]);
  assert.ok(huge.length >= 3 && huge.every((x) => x.text.length <= 15_000));
});
