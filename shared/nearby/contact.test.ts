import { test } from "node:test";
import assert from "node:assert/strict";
import { directionsUrl, phoneLinks } from "./contact.ts";

test("CH-14.R5.1: each phone in an OpenStreetMap field becomes a tel: link", () => {
  assert.deepEqual(phoneLinks("+91 80885 28034"), [{ display: "+91 80885 28034", tel: "tel:+918088528034" }]);
  assert.deepEqual(phoneLinks("+91 99006 16965;+91 81477 90774"), [
    { display: "+91 99006 16965", tel: "tel:+919900616965" },
    { display: "+91 81477 90774", tel: "tel:+918147790774" },
  ]);
  assert.deepEqual(
    phoneLinks("+91 80 4121 0200;+91 98454 37304").map((p) => p.tel),
    ["tel:+918041210200", "tel:+919845437304"],
  );
  assert.deepEqual(phoneLinks("+91-7573893003")[0]?.tel, "tel:+917573893003");
  assert.deepEqual(phoneLinks("08026632258"), [{ display: "08026632258", tel: "tel:+918026632258" }]);
  assert.deepEqual(phoneLinks("98450 12345")[0]?.tel, "tel:+919845012345");
  assert.deepEqual(phoneLinks("919845012345")[0]?.tel, "tel:+919845012345");
  assert.deepEqual(phoneLinks("1800 180 1234")[0]?.tel, "tel:18001801234");
});

test("CH-14.R5.1: no number, no Call button", () => {
  assert.deepEqual(phoneLinks(null), []);
  assert.deepEqual(phoneLinks(""), []);
  assert.deepEqual(phoneLinks("N/A"), []);
  assert.deepEqual(phoneLinks("12345"), []);
  assert.deepEqual(phoneLinks("+44 20 7946 0000"), []);
  // The same number twice is one button.
  assert.equal(phoneLinks("08026632258, 080 2663 2258").length, 1);
});

test("CH-14.R5.2: directions open a maps link to the place's latitude and longitude", () => {
  assert.equal(
    directionsUrl(12.9262377, 77.59281958),
    "https://www.google.com/maps/dir/?api=1&destination=12.926238,77.592820",
  );
});
