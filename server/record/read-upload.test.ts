import { test } from "node:test";
import assert from "node:assert/strict";
import { LlmUnusable, type LlmCall } from "../ai/llm.ts";
import { platformPrompt } from "../ai/platform-prompts.ts";
import type { LlmExtract } from "../../shared/schemas/sources.ts";
import { readUpload } from "./read-upload.ts";

const answer: LlmExtract = {
  readable: true,
  docType: "lab_report",
  title: "Renal function test",
  date: "2026-11-30",
  facility: "Demo Lab",
  author: null,
  lines: [
    {
      page: 2,
      kind: "lab_value",
      text: "Serum creatinine 0.9 mg/dL (0.6 - 1.1)",
      test: "Serum creatinine",
      value: "0.9",
      unit: "mg/dL",
      refRange: "0.6 - 1.1",
      flag: null,
      side: null,
      medicine: null,
      sourceText: "should not be kept",
    },
  ],
};

/** A fake LLM that records what it was asked and answers `reply` (or throws it). */
function fake(reply: LlmExtract | Error) {
  const calls: Parameters<LlmCall>[0][] = [];
  const llm = (async (args: Parameters<LlmCall>[0]) => {
    calls.push(args);
    if (reply instanceof Error) throw reply;
    return reply;
  }) as LlmCall;
  return { llm, calls };
}

const pdf = { bytes: new TextEncoder().encode("%PDF-1.4 fake"), mime: "application/pdf" as const };

test("a read sends the file inline with the read-upload prompt and keeps the lines with their pages", async () => {
  const { llm, calls } = fake(answer);
  const out = await readUpload(
    llm,
    { ...pdf, docType: "lab_report", pages: 3 },
    "2026-12-11",
    AbortSignal.timeout(1000),
  );
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.extract.lines[0]!.page, 2);
  assert.equal(out.extract.lines[0]!.id, "l1");
  assert.equal(out.extract.lines[0]!.sourceText, null, "a file quotes no words");
  assert.equal(out.extract.date, "2026-11-30");
  const call = calls[0]!;
  assert.equal(call.label, "read_upload");
  assert.equal(call.system, platformPrompt("read-upload"));
  assert.match(call.system, /Never interpret an image/);
  assert.match(call.user, /a lab report/);
  assert.match(call.user, /PDF with 3 page/);
  assert.deepEqual(call.images, [
    { mime: "application/pdf", base64: Buffer.from(pdf.bytes).toString("base64") },
  ]);
  assert.ok(call.signal, "the route's deadline is passed on");
});

test("nothing readable, no lines, a failure or a bad answer: no extract", async () => {
  const file = { ...pdf, docType: "other" as const, pages: 1 };
  const sig = () => AbortSignal.timeout(1000);
  assert.deepEqual(await readUpload(fake({ ...answer, readable: false }).llm, file, "2026-12-11", sig()), {
    ok: false,
    reason: "nothing_read",
  });
  assert.deepEqual(await readUpload(fake({ ...answer, lines: [] }).llm, file, "2026-12-11", sig()), {
    ok: false,
    reason: "nothing_read",
  });
  assert.deepEqual(
    await readUpload(fake(new LlmUnusable("no model answered")).llm, file, "2026-12-11", sig()),
    { ok: false, reason: "llm_failed" },
  );
  // Only blank lines: nothing was read.
  const blank = { ...answer, lines: [{ ...answer.lines[0]!, text: "   " }] };
  assert.deepEqual(await readUpload(fake(blank).llm, file, "2026-12-11", sig()), {
    ok: false,
    reason: "nothing_read",
  });
  // A photo is page 1, whatever the model says.
  const photo = await readUpload(
    fake(answer).llm,
    { bytes: new Uint8Array([0xff, 0xd8, 0xff]), mime: "image/jpeg", docType: "lab_report", pages: 1 },
    "2026-12-11",
    sig(),
  );
  assert.equal(photo.ok && photo.extract.lines[0]!.page, 1);
  // A printed date after today is not trusted.
  const future = await readUpload(fake({ ...answer, date: "2027-01-01" }).llm, file, "2026-12-11", sig());
  assert.equal(future.ok && future.extract.date, null);
});
