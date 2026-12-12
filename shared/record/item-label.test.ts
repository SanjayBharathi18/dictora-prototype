import { test } from "node:test";
import assert from "node:assert/strict";
import { itemLabel } from "./item-label.ts";
import type { RecordItem } from "./view.ts";
import { extractLine } from "../schemas/record-extract.ts";

const recording = (o: Partial<RecordItem> = {}): RecordItem => ({
  id: "ri-1",
  kind: "recording",
  title: "My knee, in my words",
  date: "2026-12-01",
  createdAt: "2026-12-01T10:00:00Z",
  source: "Her recording",
  author: null,
  text: "my knee hurts on the stairs",
  extract: null,
  extractMode: null,
  hasFile: false,
  mime: null,
  pages: null,
  hidden: false,
  demo: false,
  ...o,
});

test("a recording claims an AI summary only when the LLM read it into lines (C9, CH-11)", () => {
  assert.equal(itemLabel(recording()).text, "Words from your recording · not checked by a doctor");
  const summary: RecordItem["extract"] = {
    docType: "visit_recording",
    title: "My knee, in my words",
    date: null,
    facility: null,
    author: null,
    lines: [
      extractLine({
        id: "l1",
        kind: "other",
        text: "Knee pain on the stairs",
        sourceText: "my knee hurts on the stairs",
      }),
    ],
  };
  assert.equal(
    itemLabel(recording({ extract: summary, extractMode: "live" })).text,
    "AI summary of your recording · not checked by a doctor",
  );
  // A scripted (demo) summary or a failed read never reads as a live AI summary.
  for (const extractMode of ["demo", "failed", "none"] as const)
    assert.match(itemLabel(recording({ extract: summary, extractMode })).text, /^Words from your recording/);
});

test("other items keep their own label, with the hospital and date where it has them", () => {
  const abha = recording({ kind: "abha", source: "AIIMS Madurai", date: "2024-03-02", text: null });
  assert.equal(itemLabel(abha).text, "ABHA record (demo) · AIIMS Madurai · 2 Mar 2024");
  assert.equal(
    itemLabel(recording({ kind: "upload" })).text,
    "Read by AI from your upload · not checked by a doctor",
  );
});

test("the doctor she shares with reads her items as hers, not “your”", () => {
  assert.equal(
    itemLabel(recording({ kind: "upload" }), "en-IN", "doctor").text,
    "Read by AI from her upload · not checked by a doctor",
  );
  assert.equal(
    itemLabel(recording(), "en-IN", "doctor").text,
    "Words from her recording · not checked by a doctor",
  );
});
