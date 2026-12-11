import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { addDoneVisit, daysAgo, freeToken } from "./db/seed-helpers.ts";
import { emptyNote } from "../shared/schemas/note.ts";
import { BANYAN_TREE, MEENAKSHI, VIKRAM } from "../shared/demo/meenakshi.ts";

const IST_MS = 5.5 * 3600_000;
const istDay = (iso: string) => new Date(Date.parse(iso) + IST_MS).toISOString().slice(0, 10);

function setup(env: Record<string, string> = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  return { cfg, db, repos };
}

test("BUG-127: a seeded visit with a token from 501 starts and ends on its own day", () => {
  const s = setup();
  for (const ago of [1, 2, 7, 20]) {
    const date = daysAgo(ago);
    const token = freeToken(s.repos, date, 501);
    const { id } = addDoneVisit(s.repos, MEENAKSHI.patientId, date, token, 600, emptyNote(), {
      hospitalId: BANYAN_TREE.id,
      doctorId: VIKRAM.id,
    });
    const v = s.db.prepare("SELECT arrived_at, started_at, confirmed_at FROM visit WHERE id = ?").get(id) as {
      arrived_at: string;
      started_at: string;
      confirmed_at: string;
    };
    for (const at of [v.arrived_at, v.started_at, v.confirmed_at])
      assert.equal(istDay(at), date, `${ago} days ago`);
    assert.ok(Date.parse(v.confirmed_at) < Date.now(), "never in the future");
    assert.ok(v.arrived_at < v.started_at && v.started_at < v.confirmed_at);
  }
});
