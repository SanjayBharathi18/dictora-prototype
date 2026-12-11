import { test } from "node:test";
import assert from "node:assert/strict";
import { haversineKm, roundKm } from "./geo.ts";

const JAYANAGAR_4TH_BLOCK = { lat: 12.925, lng: 77.5938 };
const PIN_560011 = { lat: 12.9302181, lng: 77.5851227 };

test("haversineKm: the research's own distances, symmetric, zero at the same point", () => {
  // pincodes.json gives 1.11 km from Jayanagar 4th Block to the 560011 centre.
  assert.ok(Math.abs(haversineKm(JAYANAGAR_4TH_BLOCK, PIN_560011) - 1.11) < 0.01);
  assert.equal(haversineKm(PIN_560011, JAYANAGAR_4TH_BLOCK), haversineKm(JAYANAGAR_4TH_BLOCK, PIN_560011));
  assert.equal(haversineKm(PIN_560011, PIN_560011), 0);
  // One degree of latitude is about 111 km.
  assert.ok(Math.abs(haversineKm({ lat: 12, lng: 77 }, { lat: 13, lng: 77 }) - 111.2) < 0.1);
});

test("roundKm: one decimal", () => {
  assert.equal(roundKm(0.84), 0.8);
  assert.equal(roundKm(1.26), 1.3);
  assert.equal(roundKm(0), 0);
});
