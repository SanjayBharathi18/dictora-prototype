import { BANYAN_TREE, MEENAKSHI_VISITS, VIKRAM } from "../demo/meenakshi.ts";
import { emptyNote, type RxItem } from "../schemas/note.ts";
import { visitFromNote, type RecordData, type RecordVisit } from "./record-lines.ts";

/**
 * Test data for the CH-12 tests (not used by the app): Meenakshi's three GP visits as seeded, dated from
 * `today`, plus a test discharge from Dr Vikram with apixaban (the brief's "test apixaban Rx"; CH-16 builds the
 * real one) and an AI-read upload.
 */

const base = (id: string, sourceText: string) => ({
  id,
  sourceText,
  provenance: "doctor" as const,
  flags: [],
});

export const TEST_APIXABAN: RxItem = {
  ...base("t-rx-apixaban", "Apixaban 2.5 twice a day for 14 days"),
  drugSpoken: "Apixaban",
  generic: "Apixaban",
  brand: null,
  formularyId: "apixaban",
  form: "tablet",
  strength: "2.5 mg",
  dose: "1 tablet",
  frequency: "BD",
  pattern: "1-0-1",
  timing: null,
  route: "oral",
  durationValue: 14,
  durationUnit: "days",
  instructions: null,
  readBack: "confirmed",
  overrides: [],
};

export function daysBefore(today: string, n: number): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
}

export function gpVisits(today: string): RecordVisit[] {
  return [...MEENAKSHI_VISITS]
    .sort((a, b) => a.daysAgo - b.daysAgo)
    .map((v) =>
      visitFromNote(
        {
          visitId: v.id,
          date: daysBefore(today, v.daysAgo),
          doctorId: "d-default",
          doctor: "Dr Ananya Rao",
          hospitalId: "h-default",
          hospital: "City District Hospital",
          hidden: false,
        },
        v.note,
      ),
    );
}

export function dischargeVisit(today: string, hidden = false): RecordVisit {
  const note = emptyNote();
  note.diagnosis = [
    { ...base("t-dx-tkr", "Right total knee replacement"), text: "Right TKR", kind: "final" },
  ];
  note.plan.rx = [TEST_APIXABAN];
  note.plan.followUp = {
    ...base("t-followup", "Review in the OPD after 2 weeks with an X-ray"),
    afterValue: 2,
    afterUnit: "weeks",
    condition: "with an X-ray",
  };
  return visitFromNote(
    {
      visitId: "t-discharge",
      date: daysBefore(today, 6),
      doctorId: VIKRAM.id,
      doctor: VIKRAM.name,
      hospitalId: BANYAN_TREE.id,
      hospital: BANYAN_TREE.name,
      hidden,
    },
    note,
  );
}

export function testRecord(today: string, o: { discharge?: boolean; hidden?: boolean } = {}): RecordData {
  return {
    visits: [...(o.discharge === false ? [] : [dischargeVisit(today, o.hidden)]), ...gpVisits(today)],
    items: [
      {
        itemId: "t-upload",
        kind: "upload",
        title: "Lab report",
        date: daysBefore(today, 20),
        source: "Anand Diagnostics",
        author: null,
        text: "HbA1c 7.8 %",
        hidden: false,
      },
    ],
  };
}
