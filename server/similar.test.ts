import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos, nowIso } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import type { Deps } from "./http.ts";
import { loadRecord } from "./similar/features.ts";
import { herFeatures } from "../shared/similar/features.ts";
import { extractLine } from "../shared/schemas/record-extract.ts";

/** CH-15: P5 · patients like this one, on the seeded demo database. */
function setup(env: Record<string, string> = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const d: Deps = { cfg, db, repos, llm: null, speech: null, prompts: loadPrompts() };
  return { cfg, db, repos, d };
}

const PID = "p-meenakshi";

/** An uploaded X-ray report, read (demo), that she may hide. */
function addXray(s: ReturnType<typeof setup>, hidden: boolean) {
  const extract = {
    docType: "imaging_report",
    title: "X-ray report, both knees",
    date: "2026-10-20",
    facility: "Banyan Tree Orthopaedic Hospital",
    author: null,
    lines: [
      extractLine({
        id: "l1",
        kind: "impression",
        text: "Severe tricompartmental OA, right knee, KL grade IV",
        side: "right",
      }),
    ],
  };
  s.db
    .prepare(
      `INSERT INTO record_item (id, patient_id, kind, title, item_date, source, text, extract_json, extract_mode, hidden, demo, created_at)
       VALUES ('ri-xray', ?, 'upload', 'X-ray report, both knees', '2026-10-20', 'Upload', NULL, ?, 'demo', ?, 1, ?)`,
    )
    .run(PID, JSON.stringify(extract), hidden ? 1 : 0, nowIso());
}

test("her record for P5: confirmed visits newest first, the planned knee replacement, labels in her language", () => {
  const s = setup();
  const r = loadRecord(s.d, PID, "patient", "ta-IN")!;
  assert.equal(r.record.visits.length, 3);
  assert.equal(r.record.ageYears, 72);
  assert.deepEqual(
    r.planned.map((p) => [p.id, p.side, p.hospitalId]),
    [["tkr", null, "h-default"]],
  );
  assert.match(r.planned[0]!.sourceText ?? "", /knee replacement/);
  assert.equal(r.planned[0]!.label?.key, "doctor_confirmed");
  assert.match(r.planned[0]!.label!.text, /[஀-௿]/, "the label is in Tamil");
  const h = herFeatures(r.record, r.planned[0]!);
  assert.equal(h.features.dxGroup, "M17");
  assert.equal(h.features.side, "right");
  assert.equal(loadRecord(s.d, "p-nobody", "patient", "en-IN"), null);
});

test("a doctor never gets what she hid; she still has all of it", () => {
  const s = setup();
  addXray(s, true);
  s.repos.visits.setHidden("v-meenakshi-3", true);
  const mine = loadRecord(s.d, PID, "patient", "en-IN")!;
  assert.equal(mine.record.visits.length, 3);
  assert.equal(mine.record.items.length, 1);
  assert.equal(herFeatures(mine.record, mine.planned[0] ?? null).features.kl, 4);
  const doctor = loadRecord(s.d, PID, "doctor", "en-IN")!;
  assert.equal(doctor.record.visits.length, 2);
  assert.equal(doctor.record.items.length, 0);
  assert.deepEqual(doctor.planned, [], "the referral was in the hidden visit");
  const h = herFeatures(doctor.record, null);
  assert.equal(h.features.kl, null);
  assert.equal(h.features.dxGroup, "M17", "the earlier visits still say knee OA");
});

test("an item read neither live nor from a demo file gives no read-out", () => {
  const s = setup();
  addXray(s, false);
  s.db.prepare("UPDATE record_item SET extract_mode = 'none' WHERE id = 'ri-xray'").run();
  const r = loadRecord(s.d, PID, "patient", "en-IN")!;
  assert.equal(r.record.items[0]!.extract, null);
});
