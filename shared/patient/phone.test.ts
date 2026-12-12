import { test } from "node:test";
import assert from "node:assert/strict";
import { maskedPhone, normalizePhone } from "./phone.ts";

test("normalizePhone keeps the 10 digits of an Indian mobile number", () => {
  for (const s of [
    "9845012345",
    "98450 12345",
    "+91 98450 12345",
    "+91-98450-12345",
    "091 9845012345",
    "0091 98450 12345",
    "09845012345",
    "(+91) 98450.12345",
  ])
    assert.equal(normalizePhone(s), "9845012345", s);
  assert.equal(normalizePhone("6000000000"), "6000000000");
});

test("normalizePhone refuses what is not a mobile number", () => {
  for (const s of [
    "",
    "12345",
    "5845012345", // starts with 5: not a mobile
    "080 2222 3333 4", // landline-like
    "98450123456", // 11 digits with no 0 prefix
    "12345678901234", // an ABHA number
    "98450 1234x",
    "9845012345 ext 2",
    "+44 7911 123456",
    "1".repeat(40),
  ])
    assert.equal(normalizePhone(s), null, s);
});

test("maskedPhone shows only the first and last two digits", () => {
  assert.equal(maskedPhone("9845012345"), "98xxxxxx45");
  assert.equal(maskedPhone("9000000021"), "90xxxxxx21");
  assert.equal(maskedPhone("12"), "xxxx");
});
