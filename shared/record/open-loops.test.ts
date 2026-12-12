import { test } from "node:test";
import assert from "node:assert/strict";
import { demoRecord, hba1cReport, kneeRecord } from "./demo-record.ts";
import { addDays } from "../time/days.ts";
import { drugsIn, isWatchFor, openLoops, reasonAfter, stopsIn, type LiveLoop } from "./open-loops.ts";
import type { RecordVisit } from "./view.ts";
import { emptyNote } from "../schemas/note.ts";

const TODAY = "2026-12-11";

/** A later visit, at a hospital and with a doctor of a specialty. */
function laterVisit(date: string, at: Partial<RecordVisit>): RecordVisit {
  return {
    id: `v-later-${date}`,
    date,
    confirmedAt: `${date}T08:00:00.000Z`,
    hospitalId: "h-banyan",
    hospital: "Banyan Tree Orthopaedic Hospital",
    department: "Orthopaedics OPD",
    doctorId: "d-vikram",
    doctor: "Dr Vikram Shetty",
    specialty: "Orthopaedics",
    hidden: false,
    demo: true,
    noteVersion: 1,
    note: emptyNote(),
    transcript: [],
    ...at,
  };
}

test("open loops: Meenakshi's record leaves HbA1c, the referral, the follow-up, diclofenac and the ankles open", () => {
  const loops = openLoops(demoRecord(TODAY), { today: TODAY });
  assert.deepEqual(
    loops.map((l) => [l.kind, l.text, l.mode]),
    [
      ["test", "HbA1c: ordered, no result in the record yet", "note"],
      ["referral", "Referral to Orthopaedics: for opinion on knee replacement", "note"],
      [
        "follow_up",
        "Follow-up with Dr Ananya Rao, City District Hospital: after the orthopaedic opinion",
        "note",
      ],
      ["stopped", "Diclofenac stopped: it caused the stomach burning.", "rules"],
      ["watch", "If your ankles swell, tell the doctor.", "rules"],
    ],
  );
  const [hba1c, , , diclofenac, ankles] = loops;
  // Each with its source quote, visit, doctor and date.
  assert.equal(hba1c!.visitId, "v-meenakshi-3");
  assert.equal(hba1c!.quote, "Get an HbA1c done");
  assert.equal(hba1c!.chunkId, "v:v-meenakshi-3:inv:m3-inv-hba1c");
  assert.equal(hba1c!.label, "Doctor-confirmed · Dr Ananya Rao · 12 Oct 2026");
  assert.equal(diclofenac!.drug, "Diclofenac");
  assert.equal(diclofenac!.reason, "it caused the stomach burning");
  assert.equal(diclofenac!.quote, "Please stop the diclofenac; it is causing the stomach burning");
  assert.equal(diclofenac!.visitId, "v-meenakshi-1");
  assert.match(diclofenac!.detail!, /NSAID-related gastritis/, "that visit's diagnosis, side by side");
  assert.equal(ankles!.quote, "If your ankles swell, tell me");
  assert.equal(ankles!.date, "2026-09-12");
  // The X-ray ordered in September has its result in October's findings: closed.
  assert.ok(!loops.some((l) => /X-ray/.test(l.text)));
});

test("open loops: a later result, visit or specialty closes them", () => {
  const rec = demoRecord(TODAY);
  // An upload with a matching test name closes HbA1c; one dated before the order does not.
  rec.items = [hba1cReport(addDays(TODAY, -70), "item-old")];
  assert.ok(openLoops(rec, { today: TODAY }).some((l) => l.kind === "test"));
  rec.items = [hba1cReport(addDays(TODAY, -5))];
  assert.ok(!openLoops(rec, { today: TODAY }).some((l) => l.kind === "test"));

  // Dr Vikram's visit (Orthopaedics) closes the referral, not the GP's follow-up.
  rec.visits = [laterVisit(addDays(TODAY, -1), {}), ...rec.visits];
  let kinds = openLoops(rec, { today: TODAY }).map((l) => l.kind);
  assert.ok(!kinds.includes("referral"));
  assert.ok(kinds.includes("follow_up"));
  // Back at City District Hospital: the follow-up is closed too.
  rec.visits = [
    laterVisit(TODAY, {
      id: "v-gp",
      hospitalId: "h-default",
      specialty: "General medicine",
      department: null,
    }),
    ...rec.visits,
  ];
  kinds = openLoops(rec, { today: TODAY }).map((l) => l.kind);
  assert.deepEqual(kinds, ["stopped", "watch"]);
});

test("open loops: a follow-up's due date, a re-prescribed drug, a repeated order", () => {
  const rec = demoRecord(TODAY);
  const v = laterVisit(addDays(TODAY, -40), {
    id: "v-x",
    hospitalId: "h-x",
    hospital: "X Clinic",
    doctor: "Dr X",
    specialty: "Medicine",
    department: null,
  });
  v.note.plan.followUp = {
    id: "fu",
    sourceText: "come back after 2 weeks",
    provenance: "doctor",
    flags: [],
    afterValue: 2,
    afterUnit: "weeks",
    condition: null,
  };
  v.note.plan.investigations = [
    {
      id: "i1",
      sourceText: "HbA1c again",
      provenance: "doctor",
      flags: [],
      name: "HbA1c",
      category: "lab",
      specifics: null,
      urgency: "routine",
    },
  ];
  v.note.plan.rx = [
    {
      ...rec.visits[0]!.note.plan.rx[0]!,
      id: "rx-d",
      generic: "Diclofenac",
      drugSpoken: "Diclofenac",
      sourceText: "Diclofenac 50",
    },
  ];
  rec.visits = [v, ...rec.visits];
  const loops = openLoops(rec, { today: TODAY });
  const fu = loops.find((l) => l.id === "loop:fu:v-x")!;
  assert.equal(fu.due, addDays(TODAY, -26));
  assert.match(fu.detail!, /^Was due /);
  // Counted from the visit, as the due date is ("in 2 weeks" would read as from today).
  assert.equal(fu.text, "Follow-up with Dr X, X Clinic: 2 weeks after 1 Nov 2026");
  assert.equal(loops.filter((l) => l.kind === "test").length, 1, "the newest HbA1c order stands");
  assert.equal(loops.find((l) => l.kind === "test")!.visitId, "v-x");
  assert.ok(!loops.some((l) => l.kind === "stopped"), "prescribed again after it was stopped");
});

test("open loops: live finds merge with the rules, each keeping its source", () => {
  const rec = demoRecord(TODAY);
  const live = new Map<string, LiveLoop[]>([
    [
      "v-meenakshi-1",
      [
        {
          kind: "stopped",
          drug: "diclofenac",
          reason: "it is causing the stomach burning",
          text: "Please stop the diclofenac; it is causing the stomach burning",
          sourceText: "Please stop the diclofenac; it is causing the stomach burning",
        },
      ],
    ],
    [
      "v-meenakshi-3",
      [
        {
          kind: "watch",
          drug: null,
          reason: null,
          text: "Even walking is hard",
          sourceText: "The right knee is badly worn: severe osteoarthritis.",
        },
      ],
    ],
  ]);
  const loops = openLoops(rec, { today: TODAY, live });
  const stop = loops.find((l) => l.kind === "stopped")!;
  assert.equal(stop.mode, "live", "found by both: the rules line, confirmed by the LLM");
  assert.equal(stop.text, "Diclofenac stopped: it caused the stomach burning.");
  const extra = loops.find((l) => l.kind === "watch" && l.visitId === "v-meenakshi-3")!;
  assert.equal(extra.mode, "live");
  assert.equal(extra.sourceKey, "transcript");
  assert.equal(extra.chunkId, "v:v-meenakshi-3:t:1", "the doctor's line that holds its words");
});

test("open loops: the stop and watch rules", () => {
  assert.deepEqual(stopsIn("Stop diclofenac: it caused the stomach burning."), [
    { drug: "Diclofenac", reason: "it caused the stomach burning" },
  ]);
  assert.deepEqual(stopsIn("Please stop the diclofenac; it is causing the stomach burning."), [
    { drug: "Diclofenac", reason: "it is causing the stomach burning" },
  ]);
  assert.deepEqual(stopsIn("Diclofenac was stopped because of gastritis."), [
    { drug: "Diclofenac", reason: "gastritis" },
  ]);
  assert.deepEqual(
    stopsIn("Avoid painkillers like diclofenac and ibuprofen as they upset the stomach.").map((x) => x.drug),
    ["Diclofenac", "Ibuprofen"],
  );
  assert.equal(
    stopsIn("Avoid painkillers like diclofenac and ibuprofen as they upset the stomach.")[0]!.reason,
    "they upset the stomach",
  );
  assert.deepEqual(stopsIn("Stop the atorvastatin, it causes muscle pain."), [
    { drug: "Atorvastatin", reason: "it causes muscle pain" },
  ]);
  assert.deepEqual(stopsIn("Don't stop the metformin."), []);
  assert.deepEqual(stopsIn("Continue metformin; stop nothing."), []);
  assert.deepEqual(stopsIn("Stop worrying, the knee will settle."), [], "no drug, no stop");
  assert.deepEqual(
    stopsIn("Stop zaltoprofen now."),
    [{ drug: "Zaltoprofen", reason: null }],
    "by its ending",
  );
  assert.deepEqual(stopsIn("Stop the Painfree tablets.", ["Painfree"]), [{ drug: "Painfree", reason: null }]);
  assert.equal(reasonAfter(" because of the bleeding."), "the bleeding");
  assert.equal(reasonAfter(" now"), null);

  assert.ok(isWatchFor("If your ankles swell, tell me."));
  assert.ok(isWatchFor("Come back at once if there is chest pain."));
  assert.ok(isWatchFor("Watch for black stools."));
  assert.ok(!isWatchFor("Come back in 4 weeks with the report."));
  assert.ok(!isWatchFor("If there is pain, take one paracetamol."));
  assert.ok(!isWatchFor("See me again after the orthopaedic opinion."));

  assert.deepEqual(
    drugsIn("Voveran 50 twice a day").map((d) => d.name),
    ["Diclofenac"],
    "a brand is its generic",
  );
});

test("open loops: an advice line and the words behind it are one watch-for, not two", () => {
  const watchesAfterSurgery = (live?: Map<string, LiveLoop[]>) =>
    openLoops(kneeRecord(TODAY), { today: TODAY, live })
      .filter((l) => l.kind === "watch" && l.visitId === "v-meenakshi-discharge")
      .map((l) => [l.text, l.quote, l.chunkId, l.mode]);
  const one = [
    "Watch for calf swelling or breathlessness: come to the hospital at once.",
    "If your calf swells or you feel breathless, come to the hospital at once",
    "v:v-meenakshi-discharge:adv:j-dis-advice-watch",
  ];
  assert.deepEqual(
    watchesAfterSurgery(),
    [[...one, "rules"]],
    "the advice, its spoken words and the transcript",
  );
  const said = "If your calf swells or you feel breathless, come to the hospital at once";
  const live = new Map([
    [
      "v-meenakshi-discharge",
      [{ kind: "watch" as const, drug: null, reason: null, text: said, sourceText: said }],
    ],
  ]);
  assert.deepEqual(
    watchesAfterSurgery(live),
    [[...one, "live"]],
    "the LLM's find of the same words merges in",
  );
});
