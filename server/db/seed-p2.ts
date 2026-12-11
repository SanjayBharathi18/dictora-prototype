import type { Db } from "./connection.ts";
import { createThread } from "../patient/thread.ts";
import { MEENAKSHI, MEENAKSHI_VISITS } from "../../shared/demo/meenakshi.ts";
import { rxInstructionLine } from "../../shared/i18n/instructions.ts";

/** The demo question and its answer: two days after her October visit, in the evening. */
const DEMO_VISIT = "v-meenakshi-3";
const DEMO_RX = "m3-rx-metformin";
const DEMO_QUESTION = {
  text: "சர்க்கரை மாத்திரை எப்போது சாப்பிட வேண்டும்?",
  english: "When should I take the sugar tablet?",
};

/**
 * CH-12 (P2 · talk to my prescription): this feature's demo data. Owned by CH-12.
 *
 * `server/db/seed.ts` calls it after `seedPlatform` (hospitals, doctors, Meenakshi and Karthik, from
 * `shared/demo/meenakshi.ts`), on an empty database, at a demo reset, and once on a database that lacks
 * the platform seed. It clears `thread_message`, then adds one answered example for Meenakshi, labelled demo
 * (C9): she asked in Tamil when to take her sugar tablet, and the answer is her October prescription row
 * read through the fixed instruction words, with its source (C15). A second call changes nothing.
 */
export function seed(db: Db): void {
  db.prepare("DELETE FROM thread_message").run();
  const visit = MEENAKSHI_VISITS.find((v) => v.id === DEMO_VISIT);
  const rx = visit?.note.plan.rx.find((r) => r.id === DEMO_RX);
  const row = db
    .prepare(
      `SELECT v.visit_date, v.patient_id, d.name AS doctor, h.name AS hospital FROM visit v
       LEFT JOIN doctor d ON d.id = COALESCE(v.doctor_id, 'd-default')
       LEFT JOIN hospital h ON h.id = v.hospital_id
       WHERE v.id = ? AND v.status = 'done'`,
    )
    .get(DEMO_VISIT) as
    { visit_date: string; patient_id: string; doctor: string | null; hospital: string | null } | undefined;
  if (!visit || !rx || !row || row.patient_id !== MEENAKSHI.patientId) return;
  const account = db.prepare("SELECT id FROM account WHERE phone = ?").get(MEENAKSHI.phone) as
    { id: string } | undefined;
  const asked = Date.parse(`${row.visit_date}T19:30:00+05:30`) + 2 * 86_400_000;
  const thread = createThread(db);
  const q = thread.add({
    patientId: MEENAKSHI.patientId,
    kind: "question",
    byAccount: account?.id ?? null,
    lang: "ta-IN",
    text: DEMO_QUESTION.text,
    english: DEMO_QUESTION.english,
    intent: "record",
    status: "answered",
    meta: { englishVia: "demo", method: "voice" },
    demo: true,
    at: new Date(asked).toISOString(),
  });
  thread.add({
    patientId: MEENAKSHI.patientId,
    kind: "answer",
    parentId: q.id,
    lang: "ta-IN",
    text: rxInstructionLine(rx, "ta-IN"),
    english: rxInstructionLine(rx, "en-IN"),
    intent: "record",
    mode: "rules",
    sources: [
      {
        type: "record",
        sourceKey: "doctor_confirmed",
        doctor: row.doctor,
        hospital: row.hospital,
        date: row.visit_date,
        quote: rx.sourceText,
        visitId: DEMO_VISIT,
        itemId: null,
      },
    ],
    meta: { answerKind: "record" },
    demo: true,
    at: new Date(asked + 1000).toISOString(),
  });
}
