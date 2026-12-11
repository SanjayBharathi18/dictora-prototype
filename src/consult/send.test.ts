import { test } from "node:test";
import assert from "node:assert/strict";
import { isIos } from "./send.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";

test("an iPad says it is a Mac, so touch tells it apart; a Mac and Android are not iOS", () => {
  assert.equal(isIos(IPHONE, 5), true);
  assert.equal(isIos(MAC, 5), true); // iPadOS asks for the desktop site
  assert.equal(isIos(MAC, 0), false);
  assert.equal(isIos(ANDROID, 5), false);
});
