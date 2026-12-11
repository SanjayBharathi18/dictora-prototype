import { test } from "node:test";
import assert from "node:assert/strict";
import { leadSentences, sentenceSupported, verifySummary } from "./verify-summary.ts";

const SOURCE =
  "Deep vein thrombosis, or DVT, is a blood clot that forms in a vein deep in the body. Most deep vein clots occur in the lower leg or thigh.\n" +
  "Sitting still for a long time can make you more likely to get a DVT. Common symptoms are:\n- Warmth and tenderness over the vein\n- Pain or swelling in the part of the body affected";

test("CH-12.T6 a sentence stays only if its quote is in the fetched text and it adds nothing of its own", () => {
  assert.ok(
    sentenceSupported(SOURCE, {
      text: "DVT is a blood clot that forms in a vein deep in the body.",
      quote: "DVT, is a blood clot that forms in a vein deep in the body",
    }),
  );
  assert.ok(
    !sentenceSupported(SOURCE, {
      text: "DVT is a blood clot in a deep vein.",
      quote: "DVT is always caused by surgery",
    }),
    "the quote is not in the text",
  );
  assert.ok(
    !sentenceSupported(SOURCE, {
      text: "Take apixaban to prevent a DVT.",
      quote: "Sitting still for a long time can make you more likely to get a DVT",
    }),
    "a medicine the quote does not name",
  );
  assert.ok(
    !sentenceSupported(SOURCE, {
      text: "Most clots occur within 14 days in the lower leg.",
      quote: "Most deep vein clots occur in the lower leg or thigh",
    }),
    "a number the quote does not have",
  );
  assert.ok(
    !sentenceSupported(SOURCE, {
      text: "Doctors recommend surgery, compression stockings and immediate hospital admission for everyone.",
      quote: "Most deep vein clots occur in the lower leg or thigh",
    }),
    "words of its own",
  );
});

test("CH-12.T6 the summary keeps the supported sentences in order, at most four; the lead is the text itself", () => {
  const kept = verifySummary(SOURCE, [
    {
      text: "DVT is a blood clot deep in the body.",
      quote: "is a blood clot that forms in a vein deep in the body",
    },
    { text: "It is caused by bad luck.", quote: "nothing like this" },
    {
      text: "Sitting still for a long time makes a DVT more likely.",
      quote: "Sitting still for a long time can make you more likely to get a DVT",
    },
  ]);
  assert.deepEqual(kept, [
    "DVT is a blood clot deep in the body.",
    "Sitting still for a long time makes a DVT more likely.",
  ]);
  assert.equal(
    leadSentences(SOURCE, 200),
    "Deep vein thrombosis, or DVT, is a blood clot that forms in a vein deep in the body. Most deep vein clots occur in the lower leg or thigh.",
  );
});
