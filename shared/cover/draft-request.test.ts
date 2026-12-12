import { test } from "node:test";
import assert from "node:assert/strict";
import { cardSource, draftRequest, SCHEME_NAMES, type DraftInput } from "./draft-request.ts";
import type { CoverCard } from "../schemas/cover.ts";

const card: CoverCard = {
  scheme: "pmjay",
  last4: "7Q2K",
  nameOnCard: "Asha Devi",
  method: "photo",
  mode: "live",
  demo: false,
  confirmMethod: "voice",
  confirmedAt: "2026-12-09T10:00:00.000Z",
  by: { role: "self", relation: null, you: true },
};

const input = (over: Partial<DraftInput> = {}): DraftInput => ({
  today: "2026-12-11",
  patient: { name: "Asha Devi", ageYears: 74, sex: "F" },
  hospital: { name: "Test Hospital", desk: "Arogya Mitra desk, block B", ownership: "private", demo: true },
  card,
  procedure: { name: "Total hip replacement", side: "both", source: "Named by the patient in Dictora" },
  referral: null,
  doctorNote: null,
  xray: null,
  pkg: null,
  ...over,
});

test("CH-13.T3 draft: every line is sourced, or says plainly that nothing is there", () => {
  const d = draftRequest(input());
  for (const l of d.lines)
    assert.ok(l.source !== null || /^Not (found|saved|kept|known)/.test(l.text), `${l.label}: ${l.text}`);
  const missing = d.lines.filter((l) => l.source === null).map((l) => l.label);
  assert.deepEqual(missing, [
    "Aadhaar",
    "Referral from a government hospital",
    "Doctor's note",
    "X-ray report",
    "Package rate (AB-ArK)",
  ]);
  assert.equal(d.to, "To: Arogya Mitra desk, block B (demo), Test Hospital");
  assert.equal(d.lines.find((l) => l.label === "Treatment")!.text, "Total hip replacement (both sides)");
  assert.equal(d.lines.find((l) => l.label === "Card")!.text, "Ayushman card (PM-JAY), ending 7Q2K");
  assert.equal(
    d.lines.find((l) => l.label === "Card")!.source,
    "Saved in Dictora, confirmed by voice on 9 December 2026",
  );
  // The plain text holds every line, its source and the closing words.
  for (const l of d.lines) assert.ok(d.plain.includes(`${l.label}: ${l.text}`), l.label);
  assert.match(d.plain, /\[Source: Named by the patient in Dictora\]/);
  assert.match(d.plain, /Indicative only; the scheme decides\./);
  assert.match(d.plain, /SAST 1800 425 8330 · National helpline 14555/);
});

test("CH-13.T3 draft: never more than the last 4 of a card, never Aadhaar", () => {
  const d = draftRequest(input());
  assert.doesNotMatch(d.plain, /\d{6,}/, "no long number");
  assert.doesNotMatch(d.plain, /\b\d{4}\s?\d{4}\s?\d{4}\b/, "no Aadhaar-shaped number");
  assert.equal(d.lines.find((l) => l.label === "Aadhaar")!.text, "Not kept by Dictora: please bring it");
  const none = draftRequest(input({ card: null, hospital: null }));
  assert.equal(none.to, "To: the Arogya Mitra desk");
  assert.equal(
    none.lines.find((l) => l.label === "Card")!.text,
    "Not saved in Dictora: please bring the card",
  );
  const noNumber = draftRequest(input({ card: { ...card, last4: null, scheme: "abark", demo: true } }));
  assert.equal(
    noNumber.lines.find((l) => l.label === "Card")!.text,
    "Arogya Karnataka card (AB-ArK) (demo card)",
  );
});

test("CH-13.T3 draft: found evidence is quoted with its source", () => {
  const d = draftRequest(
    input({
      referral: {
        text: "“Refer to Orthopaedics” (Dr A, District Hospital)",
        source: "Doctor-confirmed · Dr A · 1 Oct 2026",
      },
      pkg: {
        text: "₹1,00,000 for total hip replacement",
        source: "The New Indian Express, 1 August 2025 [N]",
      },
    }),
  );
  const ref = d.lines.find((l) => l.label === "Referral from a government hospital")!;
  assert.deepEqual(
    [ref.text, ref.source],
    ["“Refer to Orthopaedics” (Dr A, District Hospital)", "Doctor-confirmed · Dr A · 1 Oct 2026"],
  );
  assert.match(
    d.plain,
    /₹1,00,000 for total hip replacement {2}\[Source: The New Indian Express, 1 August 2025 \[N\]\]/,
  );
  assert.equal(
    cardSource({ ...card, demo: true, confirmMethod: "tap" }),
    "Saved in Dictora (demo card), confirmed by tap on 9 December 2026",
  );
  assert.equal(Object.keys(SCHEME_NAMES).length, 4);
});
