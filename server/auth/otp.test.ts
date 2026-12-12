import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../db/connection.ts";
import { createOtp, OTP_MAX_TRIES, OTP_TTL_MS } from "./otp.ts";

test("a code lasts 5 minutes", () => {
  const db = openDb(":memory:");
  let t = Date.parse("2026-12-10T10:00:00Z");
  const otp = createOtp(db, () => t);
  const { code } = otp.issue("9845012345");
  t += OTP_TTL_MS - 1000;
  assert.deepEqual(otp.check("9845012345", code), { ok: true });
  const next = otp.issue("9845012345");
  t += OTP_TTL_MS;
  assert.deepEqual(otp.check("9845012345", next.code), { ok: false, reason: "expired" });
});

test("a code is for its phone, a new code replaces the old one, and a restart ends both", () => {
  const db = openDb(":memory:");
  const otp = createOtp(db);
  const first = otp.issue("9845012345");
  assert.equal(otp.check("9845012346", first.code).ok, false, "no code for that phone");
  const second = otp.issue("9845012345");
  if (first.code !== second.code) assert.equal(otp.check("9845012345", first.code).ok, false);
  const third = otp.issue("9845012345");
  const restarted = createOtp(db); // a new boot: a new secret
  assert.equal(restarted.check("9845012345", third.code).ok, false);
});

test(`${OTP_MAX_TRIES} wrong tries and the code is gone`, () => {
  const db = openDb(":memory:");
  const otp = createOtp(db);
  const { code } = otp.issue("9845012345");
  const wrong = code === "123456" ? "654321" : "123456";
  for (let i = 1; i <= OTP_MAX_TRIES; i++)
    assert.deepEqual(otp.check("9845012345", wrong), {
      ok: false,
      reason: "invalid",
      attemptsLeft: OTP_MAX_TRIES - i,
    });
  assert.deepEqual(otp.check("9845012345", code), { ok: false, reason: "expired" });
});
