import { test } from "node:test";
import assert from "node:assert/strict";
import { LABEL_ICON } from "./label-chip.ts";

test("BUG-146: only a doctor's confirmation carries the shield with a tick; AI-read items do not", () => {
  const ticked = Object.entries(LABEL_ICON).filter(([, name]) => name === "shield");
  assert.deepEqual(
    ticked.map(([key]) => key),
    ["doctor_confirmed"],
  );
});
