import { test } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { clientIp, type TrustProxy } from "./guard.ts";
import { createRateLimiter } from "./http.ts";

async function ipFor(trust: TrustProxy, headers: Record<string, string>): Promise<string> {
  const app = new Hono();
  app.get("/", (c) => c.text(clientIp(c, trust)));
  return (await app.request("/", { headers })).text();
}

test("BUG-041: the client address comes only from a header our proxy sets", async () => {
  const spoofed = { "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8" };
  // No proxy: both headers are the caller's own words. In-process requests have no socket.
  assert.equal(await ipFor("off", spoofed), "local");
  // Railway: X-Real-IP is set by Railway's edge; X-Forwarded-For is ignored.
  assert.equal(await ipFor("railway", spoofed), "5.6.7.8");
  assert.equal(await ipFor("railway", { "x-real-ip": "not-an-ip" }), "local");
  // A generic proxy appends the address it saw: take the right-most hop, never the left-most.
  assert.equal(await ipFor("on", { "x-forwarded-for": "9.9.9.9, 10.0.0.7" }), "10.0.0.7");
  assert.equal(await ipFor("on", { "x-forwarded-for": "2001:db8::1" }), "2001:db8::1");
  assert.equal(await ipFor("on", { "x-forwarded-for": "9.9.9.9, junk" }), "local");
});

test("BUG-082: one request can count as several upstream calls", () => {
  let t = 0;
  const allow = createRateLimiter(10, 60_000, () => t);
  assert.ok(allow("a", 7));
  assert.ok(!allow("a", 4), "7 + 4 is over the limit");
  assert.ok(allow("a", 3));
  assert.ok(!allow("a"));
  t = 60_000;
  assert.ok(allow("a", 10), "the window slid past the old calls");
});

test("BUG-083: keys that went quiet are swept, so the map can't grow without bound", () => {
  let t = 0;
  const allow = createRateLimiter(5, 1_000, () => t);
  for (let i = 0; i < 500; i++) allow(`ip-${i}`);
  assert.equal(allow.size(), 500);
  t = 1_000;
  allow("fresh");
  assert.equal(allow.size(), 1);
  // A refused request leaves no empty entry behind.
  const strict = createRateLimiter(1, 1_000, () => t);
  assert.ok(!strict("big", 2));
  assert.equal(strict.size(), 0);
});
