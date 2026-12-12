import { test } from "node:test";
import assert from "node:assert/strict";
import { linkIsLocal, shareLink } from "./share-link.ts";

test("BUG-042: the hosted address wins over the address the page was opened with", () => {
  const cfg = { publicUrl: "https://dictora.up.railway.app/" };
  assert.equal(
    shareLink(cfg, "AB12", "https://other.example"),
    "https://dictora.up.railway.app/patient/?code=AB12",
  );
});

test("BUG-042: locally, the page's own address is used (a LAN address works from a phone)", () => {
  assert.equal(
    shareLink({ publicUrl: null }, "AB12", "http://192.168.1.5:8080"),
    "http://192.168.1.5:8080/patient/?code=AB12",
  );
  assert.equal(linkIsLocal("http://192.168.1.5:8080/patient/?code=AB12"), false);
});

test("BUG-042: a link to this computer is flagged", () => {
  assert.equal(linkIsLocal("http://localhost:8080/patient/?code=AB12"), true);
  assert.equal(linkIsLocal("http://127.0.0.1:8091/patient/?code=AB12"), true);
  assert.equal(linkIsLocal("http://[::1]:8080/patient/?code=AB12"), true);
  assert.equal(linkIsLocal("https://dictora.up.railway.app/patient/?code=AB12"), false);
});
