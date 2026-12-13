import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiErr } from "../lib/api.ts";
import { ENDED } from "./access.ts";
import { claimError, codeDigits } from "./claim.ts";

const err = (code: string, data: Record<string, unknown> = {}, status = 400) =>
  new ApiErr(status, code, "Server words.", "Server hint.", data);

test("record page: a failed claim in words, with the tries left", () => {
  assert.equal(claimError(err("code_invalid", { triesLeft: 3 })), "That code is not right. 3 tries left.");
  assert.equal(claimError(err("code_invalid", { triesLeft: 1 })), "That code is not right. 1 try left.");
  assert.match(claimError(err("code_invalid", { triesLeft: 0 })), /no tries are left/);
  assert.match(claimError(err("code_expired", {}, 409)), /expired/);
  assert.match(claimError(err("share_used", {}, 409)), /already used/);
  assert.match(claimError(err("guest_required")), /name and hospital/);
  assert.match(claimError(err("rate_limited", {}, 429)), /Too many/);
  assert.equal(claimError(err("something_else")), "Server words. Server hint.");
  assert.equal(claimError(new Error("x")), "Something went wrong. Try again.");
});

test("record page: every way an access ends has its words", () => {
  for (const code of [
    "share_pending",
    "share_declined",
    "share_revoked",
    "share_expired",
    "share_other_doctor",
    "share_not_found",
  ]) {
    assert.ok(ENDED[code]?.title, code);
    assert.ok(ENDED[code]?.text, code);
  }
});

test("record page: the code box keeps the digits of what is typed or pasted, at most six", () => {
  assert.equal(codeDigits("482 913"), "482913");
  assert.equal(codeDigits("482-913"), "482913");
  assert.equal(codeDigits("Code: 4829 13 7"), "482913");
  assert.equal(codeDigits("48a2"), "482");
  assert.equal(codeDigits(""), "");
});
