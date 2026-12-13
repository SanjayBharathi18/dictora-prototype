import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ui } from "../../../shared/i18n/ui/p1.ts";
import { NearbyStatus, PlaceKind } from "../../../shared/schemas/nearby.ts";
import { OrderStatus } from "../../../shared/schemas/orders.ts";

/** `t()` shows a missing key as itself, so a typo would put "p1.…" on her screen: each key must exist. */
test("every p1 key the Nearby view uses is in the P1 dictionary", () => {
  const src = ["./nearby.ts", "./nearby-home.ts", "./nearby-cards.ts"]
    .map((f) => readFileSync(new URL(f, import.meta.url), "utf8"))
    .join("\n");
  const used = [...src.matchAll(/\bp1\(\s*"([a-zA-Z0-9_.]+)"/g)].map((m) => `p1.${m[1]}`);
  assert.ok(used.length > 30, `found only ${used.length} keys`);
  const built = [
    ...PlaceKind.options.filter((k) => k !== "pharmacy").map((k) => `p1.kind.${k}`),
    ...["stock", "exact"].map((r) => `p1.reason.${r}`),
    ...NearbyStatus.options.filter((s) => s !== "ok").map((s) => `p1.status.${s}`),
    ...OrderStatus.options.map((s) => `p1.orders.s.${s}`),
  ];
  assert.deepEqual(
    [...used, ...built].filter((k) => !(k in ui)),
    [],
  );
});
