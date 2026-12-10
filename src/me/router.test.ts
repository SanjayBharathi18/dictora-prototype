import { test } from "node:test";
import assert from "node:assert/strict";
import { HOME, parseRoute, routeHref } from "./router.ts";

test("parseRoute reads the view and its parameters", () => {
  assert.deepEqual(parseRoute("#/visit?id=v-1&lang=ta-IN"), {
    view: "visit",
    params: { id: "v-1", lang: "ta-IN" },
  });
  assert.deepEqual(parseRoute("#/record-visit"), { view: "record-visit", params: {} });
  assert.deepEqual(parseRoute("#/Family"), { view: "family", params: {} });
});

test("parseRoute falls back to home for an empty or odd hash", () => {
  for (const hash of ["", "#", "#/", "#/../x", "#/<script>", `#/${"a".repeat(60)}`])
    assert.equal(parseRoute(hash).view, HOME, hash);
});

test("routeHref round-trips through parseRoute", () => {
  const href = routeHref("visit", { id: "v 1/2" });
  assert.equal(href, "#/visit?id=v+1%2F2");
  assert.deepEqual(parseRoute(href), { view: "visit", params: { id: "v 1/2" } });
  assert.equal(routeHref("home"), "#/home");
});
