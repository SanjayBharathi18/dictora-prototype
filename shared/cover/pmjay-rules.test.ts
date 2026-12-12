import { test } from "node:test";
import assert from "node:assert/strict";
import {
  coverAnswers,
  defaultHospitalId,
  findPlanned,
  resolveProcedure,
  type CoverHospital,
  type CoverInput,
  type CoverItem,
  type CoverVisit,
} from "./pmjay-rules.ts";
import { FACTS } from "./pmjay-facts.ts";
import { t } from "../i18n/t.ts";
import { LANGUAGES } from "../i18n/languages.ts";
import { sourceLabel } from "../record/provenance.ts";
import { DEMO_DESKS, MEENAKSHI_VISITS } from "../demo/meenakshi.ts";
import { DISCHARGE_VISIT, PLANNING_VISIT } from "../demo/knee-journey.ts";
import { emptyNote, type ConsultationNote } from "../schemas/note.ts";
import { extractLine } from "../schemas/record-extract.ts";
import type { LangCode } from "../schemas/api.ts";
import type { CoverCard, CoverResult } from "../schemas/cover.ts";

const LANGS = LANGUAGES.map((l) => l.code);
const TODAY = "2026-12-11";

const daysBefore = (n: number) =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

const BANYAN: CoverHospital = {
  id: "h-banyan",
  name: "Banyan Tree Orthopaedic Hospital",
  ownership: "private",
  demo: true,
  pmjay: {
    empanelled: ["orthopaedics"],
    pilotNoReferral: false,
    desk: "Arogya Mitra desk, ground floor",
    deskText: DEMO_DESKS.banyan,
  },
};
const CITY: CoverHospital = {
  id: "h-default",
  name: "City District Hospital",
  ownership: "public",
  demo: true,
  pmjay: { empanelled: ["general_medicine"], pilotNoReferral: false, desk: "Arogya Mitra desk, OPD block" },
};
const PILOT: CoverHospital = {
  id: "h-pilot",
  name: "Test Pilot Hospital",
  ownership: "private",
  demo: true,
  pmjay: { empanelled: ["orthopaedics"], pilotNoReferral: true, desk: null },
};

/** Her three GP visits at City District Hospital (public), newest first, as the service builds them. */
const gpVisits = (lang: LangCode): CoverVisit[] =>
  [...MEENAKSHI_VISITS].reverse().map((v) => visit(v.id, v.daysAgo, v.note, lang));

function visit(
  id: string,
  daysAgo: number,
  note: ConsultationNote,
  lang: LangCode,
  at: { hospital?: CoverHospital; doctor?: string } = {},
): CoverVisit {
  const h = at.hospital ?? CITY;
  const doctor = at.doctor ?? "Dr Ananya Rao";
  const date = daysBefore(daysAgo);
  return {
    id,
    date,
    hospitalId: h.id,
    hospitalName: h.name,
    hospitalOwnership: h.ownership,
    doctor,
    label: sourceLabel("doctor_confirmed", { doctor, date }, lang),
    labelEn: sourceLabel("doctor_confirmed", { doctor, date }, "en-IN").text,
    note,
  };
}

const DEMO_CARD: CoverCard = {
  scheme: "vay_vandana",
  last4: "4821",
  nameOnCard: "Meenakshi Sundaram",
  method: "demo_card",
  mode: "demo",
  demo: true,
  confirmMethod: "tap",
  confirmedAt: "2026-12-11T05:30:00.000Z",
  by: { role: "family", relation: "son", you: true },
};

const PACKAGES = [
  {
    id: "ka-tkr",
    procedureId: "tkr",
    scheme: "AB-ArK",
    state: "Karnataka",
    rateInr: 65000,
    tag: "N" as const,
    source: "The New Indian Express",
    sourceUrl:
      "https://www.newindianexpress.com/states/karnataka/2025/Aug/01/karnataka-to-fully-fund-joint-surgeries-in-government-hospitals",
    asOf: "2025-08-01",
    factId: "ka-joint-packages",
  },
];

/** The demo check: Karthik asks about TKR at Banyan Tree for Amma, with the demo card. */
const demoInput = (lang: LangCode, over: Partial<CoverInput> = {}): CoverInput => ({
  lang,
  audience: "patient",
  today: TODAY,
  patient: { name: "Meenakshi Sundaram", ageYears: 72, sex: "F" },
  asked: "tkr",
  hospital: BANYAN,
  card: DEMO_CARD,
  visits: gpVisits(lang),
  items: [],
  packages: PACKAGES,
  ...over,
});

const keys = (r: CoverResult, id: string) =>
  r.answers.find((a) => a.id === id)?.lines.map((l) => l.key) ?? [];
const allText = (r: CoverResult) =>
  [
    ...r.answers.flatMap((a) => [a.title, ...a.lines.map((l) => l.text), ...a.closing]),
    ...(r.eligibility ? [r.eligibility.title, ...r.eligibility.lines.map((l) => l.text)] : []),
    ...r.checklist.flatMap((c) => [c.label, c.statusText, c.detail ?? ""]),
    ...r.say,
    ...r.closing,
    r.draft?.plain ?? "",
  ].join("\n");

test("CH-13.T3 the planned procedure comes from the referral, so no hospital is assumed", () => {
  const planned = findPlanned(gpVisits("ta-IN"), "ta-IN");
  assert.ok(planned);
  assert.equal(planned.procedureId, "tkr");
  assert.equal(planned.visitId, "v-meenakshi-3");
  assert.equal(planned.fromReferral, true);
  assert.equal(planned.name, "முழங்கால் மூட்டு மாற்று அறுவை சிகிச்சை");
  assert.equal(planned.label.key, "doctor_confirmed");
  assert.equal(defaultHospitalId(planned), null, "the referral sends her elsewhere");
  // A diagnosis alone names no procedure (C1): her first two visits plan nothing.
  assert.equal(findPlanned(gpVisits("en-IN").slice(1), "en-IN"), null);
});

test("CH-13.T3 the demo case: TKR at Banyan Tree with the demo card, in English", () => {
  const r = coverAnswers(demoInput("en-IN"));
  assert.equal(r.status, "ok");
  assert.deepEqual(r.procedure, { id: "tkr", name: "Total knee replacement", short: "TKR", side: null });
  assert.deepEqual(
    r.answers.map((a) => a.id),
    ["cashless", "procedure", "cost", "preauth"],
  );
  assert.equal(r.eligibility, null, "a card is known");

  // 1. Cashless: the demo empanelment, labelled demo, and the 70+ caveats with their dates.
  const a1 = r.answers[0]!;
  assert.equal(a1.lines[0]!.key, "p3.a1.listed");
  assert.equal(a1.lines[0]!.kind, "demo");
  assert.match(a1.lines[0]!.text, /Banyan Tree Orthopaedic Hospital is listed for PM-JAY in orthopaedics/);
  assert.deepEqual(keys(r, "cashless").slice(1), [
    "p3.a1.checkSite",
    "p3.a1.notAccepted",
    "p3.a1.funding",
    "p3.a1.struggle",
  ]);
  assert.match(a1.lines[2]!.text, /In March 2026, 2,16,265 cards/);

  // 2. Covered in principle; the private-hospital rule; the referral found in her record, quoted.
  assert.deepEqual(keys(r, "procedure"), [
    "p3.a2.inPrinciple",
    "p3.a2.privateRule",
    "p3.a2.enforced",
    "p3.a2.notPilot",
    "p3.a2.committee",
    "p3.a2.referralFound",
    "p3.a2.referralOnline",
    "p3.a2.reserved",
  ]);
  const a2 = r.answers[1]!;
  assert.equal(a2.lines[0]!.text, "In principle, yes: the scheme covers Total knee replacement.");
  assert.deepEqual(a2.lines[0]!.facts, ["nat-tkr-covered", "ka-joint-packages"]);
  const ref = a2.lines.find((l) => l.key === "p3.a2.referralFound")!;
  assert.equal(ref.kind, "record");
  assert.match(ref.text, /Dr Ananya Rao, City District Hospital, 12 October 2026/);
  assert.equal(ref.record?.id, "v-meenakshi-3");
  assert.equal(ref.record?.quote, "I am referring you to Orthopaedics for an opinion on knee replacement");
  assert.equal(ref.record?.label.text, "Doctor-confirmed · Dr Ananya Rao · 12 Oct 2026");
  assert.match(a2.lines.at(-1)!.text, /294 of Karnataka's 1,650 procedures.*not known/);

  // 3. The package, paid by the scheme [N]; cashless window [P]; ask the desk; NPPA caps as context.
  const a3 = r.answers[2]!;
  assert.equal(
    a3.lines[0]!.text,
    "Karnataka's package for Total knee replacement is ₹65,000, paid by the scheme.",
  );
  assert.deepEqual(a3.lines[0]!.facts, ["ka-joint-packages"]);
  assert.ok(a3.lines.some((l) => l.key === "p3.a3.askCharge"));
  assert.match(a3.lines.find((l) => l.key === "p3.a3.cashless")!.text, /from 3 days before to 15 days after/);
  assert.equal(r.caps?.length, 9);
  assert.deepEqual(r.caps?.[0], { component: "Femoral, cobalt-chromium", cap: "₹32,063.79" });

  // 4. The checklist: ticked only from her card and her record. The X-ray in a visit's findings is not a report.
  assert.deepEqual(
    r.checklist.map((c) => [c.id, c.status]),
    [
      ["card", "have"],
      ["aadhaar", "missing"],
      ["referral", "have"],
      ["doctor_note", "missing"],
      ["xray", "missing"],
    ],
  );
  assert.equal(r.checklist[0]!.statusText, "Saved: ending 4821");
  assert.equal(r.checklist[0]!.detail, "Demo card (fictional)");
  assert.equal(r.checklist[2]!.record?.id, "v-meenakshi-3");
  assert.equal(r.answers[3]!.lines.find((l) => l.key === "p3.a4.found")!.text, "2 of 5 are in the record.");
  assert.equal(
    r.answers[3]!.lines.find((l) => l.key === "p3.a4.where")!.text,
    "At Banyan Tree Orthopaedic Hospital: Arogya Mitra desk, ground floor.",
  );

  // Every answer ends with the closing and a desk (C21).
  for (const a of r.answers)
    assert.deepEqual(a.closing, [
      "Indicative only; the scheme decides.",
      "Where to ask: the Arogya Mitra desk at Banyan Tree Orthopaedic Hospital; SAST helpline 1800 425 8330; national helpline 14555.",
    ]);
  // Each fact cited is listed with its tag and date.
  const cited = new Set(r.answers.flatMap((a) => a.lines.flatMap((l) => l.facts)));
  for (const id of cited)
    assert.ok(
      r.facts.some((f) => f.id === id),
      id,
    );
  const pkg = r.facts.find((f) => f.id === "ka-joint-packages")!;
  assert.deepEqual([pkg.tag, pkg.dateText, pkg.source], ["N", "1 August 2025", "The New Indian Express"]);
  assert.equal(r.facts.find((f) => f.id === "ka-referral-rule")!.dateText, "checked 10 December 2026");

  // The spoken script: the same phrases, the amount as a number, the closing last.
  assert.equal(r.say[0], "About Total knee replacement at Banyan Tree Orthopaedic Hospital.");
  assert.ok(r.say.includes("The hospital details are demo data."));
  assert.ok(r.say.some((s) => s.includes("₹65,000")));
  assert.ok(r.say.includes("The record has a referral from Dr Ananya Rao, City District Hospital."));
  assert.deepEqual(r.say.slice(-2), r.closing);
});

test("CH-13.T3 the draft request: English, every line sourced, the referral quoted", () => {
  const r = coverAnswers(demoInput("ta-IN"));
  const d = r.draft!;
  assert.equal(d.to, "To: Arogya Mitra desk, ground floor (demo), Banyan Tree Orthopaedic Hospital");
  const line = (label: string) => d.lines.find((l) => l.label === label)!;
  assert.equal(line("Patient").text, "Meenakshi Sundaram, 72 years, female");
  assert.equal(line("Card").text, "Ayushman Vay Vandana card (PM-JAY, 70+), ending 4821 (demo card)");
  assert.match(
    line("Card").source!,
    /^Saved in Dictora \(demo card\), confirmed by tap on 11 December 2026$/,
  );
  assert.equal(line("Treatment").text, "Total knee replacement");
  assert.match(line("Treatment").source!, /^Doctor-confirmed · Dr Ananya Rao · 12 Oct 2026: “Orthopaedics/);
  assert.match(
    line("Referral from a government hospital").text,
    /“I am referring you to Orthopaedics for an opinion on knee replacement” \(Dr Ananya Rao, City District Hospital, government hospital\)/,
  );
  assert.equal(line("Doctor's note").text, "Not found in the record");
  assert.equal(line("Package rate (AB-ArK)").source, "The New Indian Express, 1 August 2025 [N]");
  assert.doesNotMatch(d.plain, /[஀-௿]/, "no Tamil in the desk's draft");
  assert.match(
    d.footer,
    /Indicative only; the scheme decides\. SAST 1800 425 8330 · National helpline 14555\./,
  );
});

test("CH-13.T3 in all 7 languages: the closing, the desk, ₹65,000 and the phone numbers survive", () => {
  for (const lang of LANGS) {
    const r = coverAnswers(demoInput(lang));
    for (const a of r.answers) {
      assert.equal(a.closing[0], t("p3.closing", lang), `${lang} ${a.id}`);
      assert.match(a.closing[1]!, /1800 425 8330/, `${lang} ${a.id}`);
      assert.match(a.closing[1]!, /14555/, `${lang} ${a.id}`);
      assert.match(a.closing[1]!, /Banyan Tree Orthopaedic Hospital/, `${lang} ${a.id}`);
      assert.ok(a.lines.length > 0);
      for (const l of a.lines) assert.doesNotMatch(l.text, /\{\w+\}/, `${lang} ${l.key}: a placeholder left`);
    }
    assert.match(r.answers[2]!.lines[0]!.text, /₹65,000/, lang);
    assert.match(r.answers[0]!.lines[2]!.text, /2,16,265/, lang);
    assert.ok(
      r.say.some((s) => s.includes("₹65,000")),
      lang,
    );
    assert.ok(
      r.say.some((s) => s.includes("14555")),
      lang,
    );
    assert.notEqual(r.answers[0]!.title, "p3.a1.title", `${lang}: the phrase exists`);
  }
  const ta = coverAnswers(demoInput("ta-IN"));
  assert.equal(
    ta.answers[1]!.lines[0]!.text,
    "கொள்கை அளவில், ஆம்: முழங்கால் மூட்டு மாற்று அறுவை சிகிச்சை திட்டத்தில் அடங்கும்.",
  );
  assert.equal(ta.closing[0], "இது தோராயமான தகவல் மட்டுமே; இறுதி முடிவு திட்டத்தினுடையது.");
  assert.match(ta.answers[2]!.lines[0]!.text, /தொகுப்புக் கட்டணம் ₹65,000/);
  assert.match(ta.answers[1]!.lines.find((l) => l.key === "p3.a2.referralFound")!.text, /12 அக்டோபர்,? 2026/);
});

test("CH-13.T3 never 'you are covered' or 'not covered', and nothing unverified, in any case", () => {
  const cases: Partial<CoverInput>[] = [
    {},
    { hospital: CITY },
    { hospital: PILOT },
    { hospital: null, audience: "doctor" },
    { card: null },
    { asked: "cataract operation" },
    { asked: null, visits: [] },
    { patient: { name: "X", ageYears: 60, sex: "M" }, card: null },
  ];
  for (const c of cases)
    for (const lang of LANGS) {
      const text = allText(coverAnswers(demoInput(lang, c)));
      assert.doesNotMatch(text, /\b(you|she|he) (are|is) (not )?covered\b/i);
      assert.doesNotMatch(text, /UNVERIFIED|\bGST\b|both knees? rate|upgrade/i);
    }
  // Every fact the engine can cite exists in the fact base (fact() throws otherwise).
  assert.ok(FACTS.length >= 27);
});

test("CH-13.T3 a government hospital: no referral rule, referral not needed, not listed for orthopaedics", () => {
  const r = coverAnswers(demoInput("en-IN", { hospital: CITY }));
  assert.equal(keys(r, "cashless")[0], "p3.a1.notListed");
  assert.match(
    r.answers[0]!.lines[0]!.text,
    /City District Hospital is not listed for PM-JAY in orthopaedics/,
  );
  const k = keys(r, "procedure");
  assert.ok(k.includes("p3.a2.public"));
  assert.ok(
    !k.includes("p3.a2.privateRule") && !k.includes("p3.a2.reserved") && !k.includes("p3.a2.referralOnline"),
  );
  assert.ok(k.includes("p3.a2.referralFound"), "her referral is still shown, with its source");
  assert.equal(r.checklist.find((c) => c.id === "referral")!.status, "not_needed");
  assert.match(r.answers[3]!.lines.find((l) => l.key === "p3.a4.found")!.text, /^1 of 4/);
  assert.ok(!r.say.includes(t("p3.say.private", "en-IN")));
});

test("CH-13.T3 a pilot hospital treats without a referral", () => {
  const r = coverAnswers(demoInput("en-IN", { hospital: PILOT }));
  const k = keys(r, "procedure");
  assert.ok(k.includes("p3.a2.isPilot"));
  assert.ok(!k.includes("p3.a2.privateRule") && !k.includes("p3.a2.notPilot"));
  assert.match(
    r.answers[1]!.lines[1]!.text,
    /one of the four Bengaluru pilot hospitals.*\(from February 2026\)/,
  );
  assert.equal(r.checklist.find((c) => c.id === "referral")!.status, "not_needed");
  assert.ok(!keys(r, "preauth").includes("p3.a4.where"), "no desk known: no desk line");
});

test("CH-13.T3 no hospital (a guest doctor): the general rules and any desk", () => {
  const r = coverAnswers(demoInput("en-IN", { hospital: null, audience: "doctor" }));
  assert.equal(r.audience, "doctor");
  assert.equal(r.hospital, null);
  assert.equal(keys(r, "cashless")[0], "p3.a1.noHospital");
  assert.ok(keys(r, "procedure").includes("p3.a2.anyPrivate"));
  assert.equal(
    r.closing[1],
    "Where to ask: the hospital's Arogya Mitra desk; SAST helpline 1800 425 8330; national helpline 14555.",
  );
  assert.equal(r.draft?.to, "To: the Arogya Mitra desk");
  assert.equal(r.say[0], "About Total knee replacement.");
});

test("CH-13.T3 an unknown or missing procedure: say so, and name the desk", () => {
  const u = coverAnswers(demoInput("en-IN", { asked: "cataract operation" }));
  assert.equal(u.status, "unknown_procedure");
  assert.equal(u.asked, "cataract operation");
  assert.equal(u.procedure, null);
  assert.equal(u.answers.length, 1);
  assert.equal(
    u.answers[0]!.lines[0]!.text,
    "I don't have this one yet; the Arogya Mitra desk or 14555 can tell you.",
  );
  assert.deepEqual(u.answers[0]!.closing, u.closing);
  assert.deepEqual([u.checklist, u.draft, u.caps], [[], null, null]);
  assert.equal(u.say[0], u.answers[0]!.lines[0]!.text);

  const n = coverAnswers(demoInput("ta-IN", { asked: null, visits: [] }));
  assert.equal(n.status, "no_procedure");
  assert.equal(n.answers[0]!.lines[0]!.key, "p3.noProc");
  assert.deepEqual(n.say.slice(-2), n.closing);
});

test("CH-13.T3 no card: eligibility and the enrolment steps in her language", () => {
  const r = coverAnswers(demoInput("ta-IN", { card: null }));
  assert.ok(r.eligibility);
  assert.deepEqual(
    r.eligibility.lines.map((l) => l.key),
    [
      "p3.elig.all70",
      "p3.elig.age70",
      "p3.elig.topup",
      "p3.elig.karnataka",
      "p3.elig.otherSchemes",
      "p3.elig.steps",
      "p3.elig.step1",
      "p3.elig.step2",
      "p3.elig.step3",
    ],
  );
  assert.match(r.eligibility.lines[1]!.text, /வயது 72/);
  assert.match(r.eligibility.lines[2]!.text, /₹5 லட்சம்/);
  assert.match(r.eligibility.lines[8]!.text, /\+91 72908 23838/);
  assert.deepEqual(r.eligibility.closing, r.closing);
  assert.equal(r.checklist[0]!.status, "missing");
  assert.ok(r.say.includes(t("p3.say.noCard", "ta-IN")));
  assert.ok(r.facts.some((f) => f.id === "nat-enrol"));
  assert.equal(
    r.draft?.lines.find((l) => l.label === "Card")?.text,
    "Not saved in Dictora: please bring the card",
  );
});

test("CH-13.T3 under 70 with a family card: no 70+ caveat; under 70 with no card: ask 14555", () => {
  const card: CoverCard = { ...DEMO_CARD, scheme: "pmjay", demo: false, method: "voice", mode: "rules" };
  const r = coverAnswers(demoInput("en-IN", { patient: { name: "X", ageYears: 60, sex: "M" }, card }));
  assert.deepEqual(keys(r, "cashless"), ["p3.a1.listed", "p3.a1.checkSite"]);
  assert.ok(!r.say.includes(t("p3.say.caveat", "en-IN")));
  const n = coverAnswers(demoInput("en-IN", { patient: { name: "X", ageYears: 60, sex: "M" }, card: null }));
  assert.equal(n.eligibility!.lines[1]!.key, "p3.elig.under70");
  assert.match(n.eligibility!.lines[1]!.text, /under 70.*14555/);
});

test("CH-13.T3 a referral from a private hospital is not the government referral", () => {
  const note = emptyNote();
  note.plan.referral = {
    id: "r1",
    sourceText: "Please see an orthopaedic surgeon for the knee",
    provenance: "doctor",
    flags: [],
    to: "Orthopaedics",
    reason: "knee pain",
  };
  const r = coverAnswers(
    demoInput("en-IN", {
      visits: [visit("v-private", 10, note, "en-IN", { hospital: PILOT, doctor: "Dr P" })],
    }),
  );
  const k = keys(r, "procedure");
  assert.ok(k.includes("p3.a2.referralPrivate") && !k.includes("p3.a2.referralFound"));
  assert.match(
    r.answers[1]!.lines.find((l) => l.key === "p3.a2.referralPrivate")!.text,
    /Test Pilot Hospital/,
  );
  assert.equal(r.checklist.find((c) => c.id === "referral")!.status, "missing");
});

test("CH-13.T3 the doctor's note and the X-ray report tick only from what is there", () => {
  const plan = emptyNote();
  plan.diagnosis = [
    {
      id: "d1",
      sourceText: "Right TKR advised",
      provenance: "doctor",
      flags: [],
      text: "Severe OA right knee; right total knee replacement advised",
      kind: "final",
    },
  ];
  const vikram = visit("v-vikram", 1, plan, "en-IN", { hospital: BANYAN, doctor: "Dr Vikram Shetty" });
  const xray: CoverItem = {
    id: "ri-xray",
    title: "X-ray report, both knees",
    date: daysBefore(65),
    label: sourceLabel("ai_read_upload", {}, "en-IN"),
    labelEn: "Read by AI from your upload · not checked by a doctor",
    extract: {
      docType: "imaging_report",
      title: "X-ray report, both knees",
      date: daysBefore(65),
      facility: "City Diagnostics",
      author: null,
      lines: [
        extractLine({
          id: "l1",
          kind: "finding",
          text: "Joint space narrowing, right knee",
          test: "X-ray both knees AP",
        }),
        extractLine({
          id: "l2",
          kind: "impression",
          text: "Severe tricompartmental OA, right knee, KL grade IV",
        }),
      ],
    },
  };
  const mri: CoverItem = { ...xray, id: "ri-mri", title: "MRI report, right knee", extract: null };
  const r = coverAnswers(demoInput("en-IN", { visits: [vikram, ...gpVisits("en-IN")], items: [mri, xray] }));
  const planned = findPlanned([vikram, ...gpVisits("en-IN")], "en-IN")!;
  assert.equal(planned.fromReferral, false);
  assert.equal(defaultHospitalId(planned), "h-banyan", "the visit that planned it is the default hospital");
  assert.equal(r.procedure?.side, "right");
  const note = r.checklist.find((c) => c.id === "doctor_note")!;
  assert.equal(note.status, "have");
  assert.equal(note.record?.id, "v-vikram");
  assert.match(note.detail!, /^Dr Vikram Shetty, Banyan Tree Orthopaedic Hospital, /);
  const x = r.checklist.find((c) => c.id === "xray")!;
  assert.equal(x.status, "have");
  assert.deepEqual(
    [x.record?.kind, x.record?.id, x.record?.quote],
    ["item", "ri-xray", "Severe tricompartmental OA, right knee, KL grade IV"],
  );
  assert.match(r.answers[3]!.lines.find((l) => l.key === "p3.a4.found")!.text, /^4 of 5/);
  assert.match(
    r.draft!.lines.find((l) => l.label === "Treatment")!.text,
    /^Total knee replacement \(right\)$/,
  );
  assert.equal(
    r.draft!.lines.find((l) => l.label === "X-ray report")!.source,
    "Read by AI from your upload · not checked by a doctor",
  );
  // A hip X-ray does not count for a knee.
  const hip: CoverItem = {
    ...xray,
    id: "ri-hip",
    title: "X-ray report, pelvis with both hips",
    extract: null,
  };
  assert.equal(
    coverAnswers(demoInput("en-IN", { items: [hip] })).checklist.find((c) => c.id === "xray")!.status,
    "missing",
  );
});

test("CH-13.T3 the procedure: an id, her words in any script, or the planned one", () => {
  const planned = findPlanned(gpVisits("en-IN"), "en-IN");
  assert.equal(resolveProcedure("tkr", null).procedure?.id, "tkr");
  assert.equal(resolveProcedure("THR", null).procedure?.id, "thr");
  assert.equal(resolveProcedure("knee replacement please", null).procedure?.id, "tkr");
  assert.equal(resolveProcedure("முழங்கால் மூட்டு மாற்று", null).procedure?.id, "tkr");
  assert.equal(resolveProcedure("कूल्हा प्रत्यारोपण", null).procedure?.id, "thr");
  assert.deepEqual(resolveProcedure("kidney stone", planned), {
    status: "unknown_procedure",
    procedure: null,
    asked: "kidney stone",
  });
  assert.equal(resolveProcedure(null, planned).procedure?.id, "tkr");
  assert.equal(resolveProcedure("  ", null).status, "no_procedure");
});

test("BUG-184: the desk and ₹5 lakh are in her language; the desk's draft stays English", () => {
  for (const lang of LANGS) {
    const r = coverAnswers(demoInput(lang, { card: null }));
    const where = r.answers[3]!.lines.find((l) => l.key === "p3.a4.where")!.text;
    const topup = r.eligibility!.lines.find((l) => l.key === "p3.elig.topup")!.text;
    assert.match(where, /Banyan Tree Orthopaedic Hospital/, lang);
    assert.match(topup, /₹5\b/, lang);
    if (lang === "en-IN") {
      assert.equal(where, "At Banyan Tree Orthopaedic Hospital: Arogya Mitra desk, ground floor.");
      assert.match(topup, /₹5 lakh a year/);
    } else {
      assert.ok(where.includes(DEMO_DESKS.banyan[lang]), `${lang}: ${where}`);
      assert.doesNotMatch(where.replace("Banyan Tree Orthopaedic Hospital", ""), /[A-Za-z]{3,}/, lang);
      assert.doesNotMatch(topup, /lakh/i, lang);
    }
    assert.match(r.draft!.to, /^To: Arogya Mitra desk, ground floor \(demo\), Banyan Tree/, lang);
  }
  assert.equal(
    coverAnswers(demoInput("ta-IN")).answers[3]!.lines.find((l) => l.key === "p3.a4.where")!.text,
    "Banyan Tree Orthopaedic Hospital-இல்: ஆரோக்ய மித்ரா உதவி மையம், தரைத் தளம்.",
  );
  // A hospital that gives its desk only in English: as written.
  const plain = { ...BANYAN, pmjay: { ...BANYAN.pmjay, deskText: undefined } };
  assert.match(
    coverAnswers(demoInput("ta-IN", { hospital: plain })).answers[3]!.lines.find(
      (l) => l.key === "p3.a4.where",
    )!.text,
    /: Arogya Mitra desk, ground floor\.$/,
  );
});

test("after surgery: the planned procedure and the doctor's note come from the plan, not the discharge", () => {
  const at = { hospital: BANYAN, doctor: "Dr Vikram Shetty" };
  const visits = [
    visit(DISCHARGE_VISIT.id, DISCHARGE_VISIT.daysAgo, DISCHARGE_VISIT.note, "en-IN", at),
    visit(PLANNING_VISIT.id, PLANNING_VISIT.daysAgo, PLANNING_VISIT.note, "en-IN", at),
    ...gpVisits("en-IN"),
  ];
  const planned = findPlanned(visits, "en-IN")!;
  assert.deepEqual(
    [planned.visitId, planned.sourceText, planned.side],
    [PLANNING_VISIT.id, "Right total knee replacement", "right"],
    "“Status post right total knee replacement” is done, not planned",
  );
  const note = coverAnswers(demoInput("en-IN", { visits })).checklist.find((c) => c.id === "doctor_note")!;
  assert.deepEqual(
    [note.status, note.record?.id, note.record?.quote],
    ["have", PLANNING_VISIT.id, "Right total knee replacement"],
    "the note advising the operation is the planning visit's",
  );
});
