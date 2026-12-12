import type { LangCode } from "../schemas/api.ts";
import type { ConsultationNote } from "../schemas/note.ts";
import type { SourceLabel } from "../schemas/platform.ts";
import type { RecordExtract } from "../schemas/record-extract.ts";
import type {
  AnswerId,
  ChecklistItem,
  CoverAnswer,
  CoverCard,
  CoverLine,
  CoverResult,
  FactOut,
  HospitalPmjay,
  PlannedRef,
  PmjayPackage,
  RecordRef,
} from "../schemas/cover.ts";
import { t, type Vars } from "../i18n/t.ts";
import {
  findProcedures,
  plannedProcedures,
  procedureById,
  PROCEDURES,
  type Procedure,
  type ProcedureId,
} from "../record/procedures.ts";
import { DATES, DESK, fact, KNEE_IMPLANT_CAPS, NUMBERS } from "./pmjay-facts.ts";
import { count, dateText, inr, monthText } from "./format.ts";
import { draftRequest, type DraftEvidence } from "./draft-request.ts";

/**
 * P3's rules engine (CH-13.R3–R5): from the fact base, the hospital's PM-JAY data, her age, her card and her
 * record, the four answers (cashless here? is the operation covered? anything to pay? pre-authorisation help),
 * eligibility when no card is known, the checklist, the draft request and the spoken script.
 *
 * Pure and deterministic: no LLM writes an answer. Every line is a fixed phrase from `shared/i18n/ui/p3.ts` with
 * numbers, amounts, phone numbers and dates as variables (C5), and carries the facts it rests on, the record
 * line it quotes (C19), or the demo label (C9). It never says "you are covered" or "you are not covered"; each
 * answer ends "Indicative only; the scheme decides" and names a desk (C21). It finds a procedure only where a
 * doctor wrote it or she named it, never from a diagnosis (C1).
 */

/** The hospital being asked about, with its `pmjay_json` parsed. */
export type CoverHospital = {
  id: string;
  name: string;
  ownership: "private" | "public";
  demo: boolean;
  pmjay: HospitalPmjay;
};

/** A confirmed visit of hers, newest first. For a doctor, hidden visits are already left out (C18). */
export type CoverVisit = {
  id: string;
  date: string;
  hospitalId: string;
  hospitalName: string | null;
  hospitalOwnership: "private" | "public" | null;
  doctor: string | null;
  /** In the reader's language (C19). */
  label: SourceLabel;
  /** The same label in English, for the draft the desk reads. */
  labelEn: string;
  note: ConsultationNote;
};

/** A record item of hers (an upload, an ABHA record…), newest first; hidden ones left out for a doctor. */
export type CoverItem = {
  id: string;
  title: string;
  date: string | null;
  label: SourceLabel;
  labelEn: string;
  extract: RecordExtract | null;
};

export type CoverInput = {
  lang: LangCode;
  audience: "doctor" | "patient";
  /** YYYY-MM-DD: the draft's date. */
  today: string;
  patient: { name: string; ageYears: number | null; sex: string | null };
  /** A procedure id, or what she said or typed; null: the one her record plans. */
  asked: string | null;
  hospital: CoverHospital | null;
  card: CoverCard | null;
  visits: readonly CoverVisit[];
  items: readonly CoverItem[];
  packages: readonly PmjayPackage[];
};

/** Facts each procedure's "covered in principle" line rests on. */
const COVERED_FACTS: Record<ProcedureId, string[]> = {
  tkr: ["nat-tkr-covered", "ka-joint-packages"],
  thr: ["ka-joint-packages"],
};

/** Knee and hip replacements: the state committee checks their pre-authorisations (ka-joint-committee). */
const JOINT_REPLACEMENTS: ReadonlySet<ProcedureId> = new Set(["tkr", "thr"]);

/** The joint an X-ray report must name to count for the procedure. */
const JOINT: Record<ProcedureId, RegExp> = { tkr: /\bknees?\b/i, thr: /\bhips?\b/i };
const XRAY = /\bx-?\s?rays?\b|\bradiograph/i;

/** Words that make a referral one for the procedure's speciality. */
const SPECIALITY_WORDS: Record<Procedure["specialty"], RegExp> = { orthopaedics: /\bortho/i };

const DESK_FACTS = ["ka-sast-helpline", "nat-helpline"];

const referralText = (note: ConsultationNote): string | null => {
  const r = note.plan.referral;
  return r ? `${r.to} ${r.reason ?? ""}`.trim() : null;
};

/** The procedure her newest confirmed visit names, with where it was found (R3.1). */
export function findPlanned(visits: readonly CoverVisit[], lang: LangCode): PlannedRef | null {
  for (const v of visits) {
    const hit = plannedProcedures(v.note)[0];
    if (!hit) continue;
    const proc = procedureById(hit.id);
    if (!proc) continue;
    return {
      procedureId: proc.id,
      name: proc.names[lang],
      side: hit.side,
      visitId: v.id,
      date: v.date,
      doctor: v.doctor,
      hospitalId: v.hospitalId,
      hospitalName: v.hospitalName,
      sourceText: hit.sourceText,
      label: v.label,
      fromReferral: hit.sourceText === referralText(v.note),
    };
  }
  return null;
}

/**
 * The hospital to start with: the one whose visit planned the procedure. Not when the procedure was found only
 * in a referral, which sends her somewhere else.
 */
export function defaultHospitalId(planned: PlannedRef | null): string | null {
  return planned && !planned.fromReferral ? planned.hospitalId : null;
}

/** The procedures she can pick, named in her language. */
export function procedureOptions(lang: LangCode): { id: string; name: string; short: string }[] {
  return PROCEDURES.map((p) => ({ id: p.id, name: p.names[lang], short: p.short }));
}

export type Resolved =
  | { status: "ok"; procedure: Procedure; asked: null }
  | { status: "unknown_procedure"; procedure: null; asked: string }
  | { status: "no_procedure"; procedure: null; asked: null };

/** An id or her words → a curated procedure; words that name none → unknown (R3.2); nothing → the planned one. */
export function resolveProcedure(asked: string | null, planned: PlannedRef | null): Resolved {
  const a = asked?.trim() || null;
  if (a) {
    const proc = procedureById(a.toLowerCase()) ?? procedureById(findProcedures(a)[0] ?? "");
    return proc
      ? { status: "ok", procedure: proc, asked: null }
      : { status: "unknown_procedure", procedure: null, asked: a };
  }
  const proc = planned ? procedureById(planned.procedureId) : null;
  return proc
    ? { status: "ok", procedure: proc, asked: null }
    : { status: "no_procedure", procedure: null, asked: null };
}

type Found = { visit: CoverVisit; quote: string };

/** The newest referral for the procedure or its speciality; a government hospital's first (R4.2). */
function findReferral(
  visits: readonly CoverVisit[],
  proc: Procedure,
): { visit: CoverVisit; quote: string; government: boolean } | null {
  const matches = visits.filter((v) => {
    const r = v.note.plan.referral;
    if (!r) return false;
    const text = `${r.to} ${r.reason ?? ""} ${r.sourceText}`;
    return SPECIALITY_WORDS[proc.specialty].test(text) || findProcedures(text).includes(proc.id);
  });
  const pick = matches.find((v) => v.hospitalOwnership === "public") ?? matches[0];
  if (!pick) return null;
  return {
    visit: pick,
    quote: pick.note.plan.referral!.sourceText,
    government: pick.hospitalOwnership === "public",
  };
}

/** The newest visit naming the procedure outside a referral: the doctor's note for the checklist. */
function findDoctorNote(visits: readonly CoverVisit[], proc: Procedure): Found | null {
  for (const v of visits) {
    const hit = plannedProcedures({ ...v.note, plan: { ...v.note.plan, referral: null } }).find(
      (p) => p.id === proc.id,
    );
    if (hit) return { visit: v, quote: hit.sourceText };
  }
  return null;
}

/**
 * The newest X-ray report of the procedure's joint among her record items. Only a report counts: a visit's
 * findings note ("X-ray of both knees…") is the doctor's reading, not the report the desk asks for.
 */
function findXray(items: readonly CoverItem[], proc: Procedure): { item: CoverItem; quote: string } | null {
  for (const it of items) {
    const ex = it.extract;
    const texts = [it.title, ex?.title ?? "", ...(ex?.lines ?? []).map((l) => `${l.test ?? ""} ${l.text}`)];
    const imaging = ex?.docType === "imaging_report" || XRAY.test(it.title) || XRAY.test(ex?.title ?? "");
    if (!imaging || !texts.some((s) => XRAY.test(s)) || !texts.some((s) => JOINT[proc.id].test(s))) continue;
    const quote = ex?.lines.find((l) => l.kind === "impression")?.text ?? ex?.title ?? it.title;
    return { item: it, quote };
  }
  return null;
}

/** How a fact's date reads: its own date, or "checked 10 December 2026" when the source has none. */
function factOut(id: string, lang: LangCode): FactOut {
  const f = fact(id);
  const d = dateText(f.asOf, lang);
  return {
    id: f.id,
    text: f.text,
    tag: f.tag,
    source: f.source,
    sourceUrl: f.sourceUrl,
    asOf: f.asOf,
    dateText: f.dated === "checked" ? t("p3.fact.checked", lang, { date: d }) : d,
  };
}

/** The four answers, eligibility, checklist, draft and spoken script for one procedure at one hospital. */
export function coverAnswers(input: CoverInput): CoverResult {
  const { lang, hospital, card } = input;
  const tr = (key: string, vars?: Vars) => t(key, lang, vars);
  const line = (
    key: string,
    vars: Vars,
    kind: CoverLine["kind"],
    facts: string[] = [],
    record: RecordRef | null = null,
  ): CoverLine => {
    for (const id of facts) fact(id); // an unknown id fails here, in the tests
    return { key, text: tr(key, vars), kind, facts, record };
  };
  const visitRef = (v: CoverVisit, quote: string | null): RecordRef => ({
    kind: "visit",
    id: v.id,
    label: v.label,
    quote,
  });

  const closingText = tr("p3.closing");
  const deskLine = hospital
    ? tr("p3.desk", { hospital: hospital.name, sast: DESK.sast, helpline: DESK.helpline })
    : tr("p3.deskAny", { sast: DESK.sast, helpline: DESK.helpline });
  const closing = [closingText, deskLine];
  const answer = (id: AnswerId, title: string, lines: CoverLine[]): CoverAnswer => ({
    id,
    title: tr(title),
    lines,
    closing,
  });

  const planned = findPlanned(input.visits, lang);
  const resolved = resolveProcedure(input.asked, planned);
  const age = input.patient.ageYears;
  const seventyPlus = card?.scheme === "vay_vandana" || age === null || age >= 70;
  const noCard = !card || card.scheme === "none";
  const hospitalOut = hospital
    ? {
        id: hospital.id,
        name: hospital.name,
        ownership: hospital.ownership,
        demo: hospital.demo,
        desk: hospital.pmjay.desk,
      }
    : null;

  // Eligibility and enrolment when no card is known (R4.5).
  const eligibility = noCard
    ? answer("eligibility", "p3.elig.title", [
        line("p3.elig.all70", {}, "fact", ["nat-70plus-all"]),
        ...(age === null
          ? []
          : age >= 70
            ? [line("p3.elig.age70", { age }, "record", ["nat-70plus-all"])]
            : [line("p3.elig.under70", { age, helpline: DESK.helpline }, "record", ["nat-helpline"])]),
        // The phrase writes "lakh" in her language (BUG-184).
        line("p3.elig.topup", { lakh: NUMBERS.topUpLakh }, "fact", ["nat-70plus-topup"]),
        line("p3.elig.karnataka", { date: dateText(DATES.karnatakaNotification, lang) }, "fact", [
          "ka-70plus-notification",
        ]),
        line("p3.elig.otherSchemes", {}, "fact", ["ka-70plus-other-schemes", "nat-70plus-choose"]),
        line("p3.elig.steps", {}, "step"),
        line("p3.elig.step1", {}, "step", ["nat-enrol"]),
        line("p3.elig.step2", {}, "step", ["nat-enrol"]),
        line("p3.elig.step3", { whatsapp: DESK.whatsapp }, "step", ["nat-enrol"]),
      ])
    : null;

  const base = {
    lang,
    audience: input.audience,
    hospital: hospitalOut,
    card,
    planned,
    eligibility,
    closing,
  };

  if (resolved.status !== "ok") {
    const only =
      resolved.status === "unknown_procedure"
        ? line("p3.unknownProc", { helpline: DESK.helpline }, "unknown", ["nat-arogya-mitra", "nat-helpline"])
        : line("p3.noProc", {}, "advice");
    const answers = [answer("procedure", "p3.a2.title", [only])];
    return {
      ...base,
      status: resolved.status,
      procedure: null,
      asked: resolved.asked,
      answers,
      checklist: [],
      draft: null,
      caps: null,
      say: [only.text, ...(noCard ? [tr("p3.say.noCard")] : []), ...closing],
      facts: collectFacts([...answers, ...(eligibility ? [eligibility] : [])], lang),
    };
  }

  const proc = resolved.procedure;
  const procName = proc.names[lang];
  const side = planned?.procedureId === proc.id ? planned.side : null;
  const pkg = input.packages.find((p) => p.procedureId === proc.id && p.rateInr !== null) ?? null;
  const isPrivate = hospital?.ownership === "private";
  const pilot = isPrivate && hospital.pmjay.pilotNoReferral;
  const pilotMonth = monthText(DATES.pilotFrom, lang);
  const hospitalKind: CoverLine["kind"] = hospital?.demo ? "demo" : "advice";
  const referral = findReferral(input.visits, proc);
  const govReferral = referral?.government ? referral : null;
  const doctorNote = findDoctorNote(input.visits, proc);
  const xray = findXray(input.items, proc);
  const speciality = tr(`p3.spec.${proc.specialty}`);

  // 1. Cashless here? (R4.1)
  const a1: CoverLine[] = [];
  if (!hospital) a1.push(line("p3.a1.noHospital", {}, "advice"));
  else if (!hospital.pmjay.empanelled.length)
    a1.push(line("p3.a1.unknown", { hospital: hospital.name }, hospitalKind));
  else
    a1.push(
      line(
        hospital.pmjay.empanelled.includes(proc.specialty) ? "p3.a1.listed" : "p3.a1.notListed",
        { hospital: hospital.name, speciality },
        hospitalKind,
      ),
    );
  a1.push(line("p3.a1.checkSite", {}, "fact", ["nat-empanelment-search"]));
  if (seventyPlus)
    a1.push(
      line(
        "p3.a1.notAccepted",
        { month: monthText(DATES.cardsMar2026, lang), count: count(NUMBERS.cardsMar2026) },
        "fact",
        ["ka-70plus-not-accepted"],
      ),
      line("p3.a1.funding", { month: monthText(DATES.funding, lang) }, "fact", ["ka-70plus-funding"]),
      line(
        "p3.a1.struggle",
        {
          date: dateText(DATES.cardsDec2026, lang),
          count: count(NUMBERS.cardsDec2026),
          blr: count(NUMBERS.cardsBengaluruUrban),
        },
        "fact",
        ["ka-70plus-dec2026"],
      ),
    );

  // 2. Is the operation covered? (R4.2)
  const a2: CoverLine[] = [
    line("p3.a2.inPrinciple", { procedure: procName }, "fact", COVERED_FACTS[proc.id]),
  ];
  if (hospital && !isPrivate)
    a2.push(line("p3.a2.public", { hospital: hospital.name }, hospitalKind, ["ka-referral-rule"]));
  else if (pilot)
    a2.push(
      line("p3.a2.isPilot", { hospital: hospital.name, month: pilotMonth }, hospitalKind, [
        "ka-pilot-no-referral",
      ]),
    );
  else {
    a2.push(
      line("p3.a2.privateRule", {}, "fact", ["ka-referral-rule"]),
      line("p3.a2.enforced", { month: monthText(DATES.referralEnforced, lang) }, "fact", [
        "ka-referral-enforced",
      ]),
    );
    a2.push(
      hospital
        ? line("p3.a2.notPilot", { hospital: hospital.name, month: pilotMonth }, hospitalKind, [
            "ka-pilot-no-referral",
          ])
        : line("p3.a2.anyPrivate", { month: pilotMonth }, "fact", ["ka-pilot-no-referral"]),
    );
  }
  if (JOINT_REPLACEMENTS.has(proc.id)) a2.push(line("p3.a2.committee", {}, "fact", ["ka-joint-committee"]));
  const referralNeeded = !hospital || (isPrivate && !pilot);
  if (govReferral) {
    a2.push(
      line(
        "p3.a2.referralFound",
        {
          doctor: govReferral.visit.doctor ?? "—",
          hospital: govReferral.visit.hospitalName ?? "—",
          date: dateText(govReferral.visit.date, lang),
        },
        "record",
        [],
        visitRef(govReferral.visit, govReferral.quote),
      ),
    );
    if (referralNeeded) a2.push(line("p3.a2.referralOnline", {}, "advice", ["ka-referral-rule"]));
  } else if (referralNeeded) {
    a2.push(
      referral
        ? line(
            "p3.a2.referralPrivate",
            { hospital: referral.visit.hospitalName ?? "—" },
            "record",
            [],
            visitRef(referral.visit, referral.quote),
          )
        : line("p3.a2.referralMissing", {}, "unknown"),
    );
  }
  if (referralNeeded)
    a2.push(
      line(
        "p3.a2.reserved",
        {
          reserved: count(NUMBERS.proceduresReserved),
          total: count(NUMBERS.proceduresTotal),
          date: dateText(DATES.reservedFrom, lang),
          procedure: procName,
        },
        "fact",
        ["ka-reserved-procedures", "nat-reserved-expansion"],
      ),
    );

  // 3. Anything to pay? (R4.3)
  const a3: CoverLine[] = [
    pkg
      ? line("p3.a3.package", { procedure: procName, amount: inr(pkg.rateInr!) }, "fact", [pkg.factId])
      : line("p3.a3.noPackage", { procedure: procName }, "unknown"),
    line("p3.a3.cashless", { before: NUMBERS.daysBefore, after: NUMBERS.daysAfter }, "fact", [
      "nat-cashless",
    ]),
    line("p3.a3.free", {}, "fact", ["ka-free-dho"]),
    line("p3.a3.penalised", { count: NUMBERS.hospitalsPenalised, year: NUMBERS.penalisedSince }, "fact", [
      "ka-penalised",
    ]),
    line("p3.a3.askCharge", {}, "advice"),
  ];
  const caps =
    proc.id === "tkr" ? KNEE_IMPLANT_CAPS.map((c) => ({ component: c.component, cap: inr(c.capInr) })) : null;
  if (caps)
    a3.push(
      line("p3.a3.caps", { date: dateText(DATES.capsUntil, lang) }, "fact", [
        "nppa-knee-caps",
        "nppa-caps-extended",
      ]),
    );

  // 4. Pre-authorisation help (R4.4): the checklist, ticked only from her record or her saved card.
  const have = tr("p3.check.have");
  const notInRecord = tr("p3.check.missing");
  const item = (
    id: ChecklistItem["id"],
    label: string,
    status: ChecklistItem["status"],
    statusText: string,
    detail: string | null = null,
    record: RecordRef | null = null,
  ): ChecklistItem => ({ id, label: tr(label), status, statusText, detail, record });
  const visitDetail = (v: CoverVisit) =>
    [v.doctor, v.hospitalName, dateText(v.date, lang)].filter(Boolean).join(", ");
  const checklist: ChecklistItem[] = [
    noCard
      ? item("card", "p3.check.card", "missing", notInRecord)
      : item(
          "card",
          "p3.check.card",
          "have",
          card.last4 ? tr("p3.check.haveCard", { last4: card.last4 }) : tr("p3.check.haveCardNoNumber"),
          card.demo ? tr("p3.check.demoCard") : null,
        ),
    item("aadhaar", "p3.check.aadhaar", "missing", tr("p3.check.aadhaarNote")),
    !referralNeeded
      ? item("referral", "p3.check.referral", "not_needed", tr("p3.check.notNeeded"))
      : govReferral
        ? item(
            "referral",
            "p3.check.referral",
            "have",
            have,
            visitDetail(govReferral.visit),
            visitRef(govReferral.visit, govReferral.quote),
          )
        : item("referral", "p3.check.referral", "missing", notInRecord),
    doctorNote
      ? item(
          "doctor_note",
          "p3.check.doctorNote",
          "have",
          have,
          visitDetail(doctorNote.visit),
          visitRef(doctorNote.visit, doctorNote.quote),
        )
      : item("doctor_note", "p3.check.doctorNote", "missing", notInRecord),
    xray
      ? item("xray", "p3.check.xray", "have", have, xray.item.title, {
          kind: "item",
          id: xray.item.id,
          label: xray.item.label,
          quote: xray.quote,
        })
      : item("xray", "p3.check.xray", "missing", notInRecord),
  ];
  const counted = checklist.filter((c) => c.status !== "not_needed");
  const foundCount = counted.filter((c) => c.status === "have").length;
  const a4: CoverLine[] = [line("p3.a4.mitra", {}, "fact", ["nat-arogya-mitra"])];
  if (hospital?.pmjay.desk) {
    // Where the desk is, in her language when the hospital gives it (BUG-184); the desk's draft keeps `desk`.
    const desk = hospital.pmjay.deskText?.[lang] ?? hospital.pmjay.desk;
    a4.push(line("p3.a4.where", { hospital: hospital.name, desk }, hospitalKind));
  }
  a4.push(
    line("p3.a4.intro", {}, "advice"),
    line("p3.a4.found", { found: foundCount, total: counted.length }, "record"),
    line("p3.a4.draft", {}, "step"),
  );

  const answers = [
    answer("cashless", "p3.a1.title", a1),
    answer("procedure", "p3.a2.title", a2),
    answer("cost", "p3.a3.title", a3),
    answer("preauth", "p3.a4.title", a4),
  ];

  // The draft request (English, for the desk), every line sourced.
  const plannedVisit =
    planned?.procedureId === proc.id ? (input.visits.find((v) => v.id === planned.visitId) ?? null) : null;
  const visitEvidence = (v: CoverVisit, quote: string): DraftEvidence => ({
    text: `“${quote}” (${[
      v.doctor,
      v.hospitalName,
      v.hospitalOwnership === "public" ? "government hospital" : null,
    ]
      .filter(Boolean)
      .join(", ")})`,
    source: v.labelEn,
  });
  const pkgFact = pkg ? fact(pkg.factId) : null;
  const draft = draftRequest({
    today: input.today,
    patient: input.patient,
    hospital: hospital
      ? { name: hospital.name, desk: hospital.pmjay.desk, ownership: hospital.ownership, demo: hospital.demo }
      : null,
    card,
    procedure: {
      name: proc.name,
      side,
      source:
        plannedVisit && planned
          ? `${plannedVisit.labelEn}: “${planned.sourceText}”`
          : "Named by the patient in Dictora",
    },
    referral: govReferral ? visitEvidence(govReferral.visit, govReferral.quote) : null,
    doctorNote: doctorNote ? visitEvidence(doctorNote.visit, doctorNote.quote) : null,
    xray: xray ? { text: `${xray.item.title}: “${xray.quote}”`, source: xray.item.labelEn } : null,
    pkg:
      pkg && pkgFact
        ? {
            text: `${inr(pkg.rateInr!)} for ${proc.name.toLowerCase()}, paid by the scheme`,
            source: `${pkgFact.source}, ${dateText(pkgFact.asOf, "en-IN")} [${pkgFact.tag}]`,
          }
        : null,
  });

  // The spoken script: the same fixed phrases, short (C5).
  const say: string[] = [
    hospital
      ? tr("p3.say.intro", { procedure: procName, hospital: hospital.name })
      : tr("p3.say.introAny", { procedure: procName }),
  ];
  if (hospital?.demo) say.push(tr("p3.say.demo"));
  if (hospital) say.push(a1[0]!.text);
  say.push(a2[0]!.text);
  if (referralNeeded) say.push(tr("p3.say.private"));
  if (govReferral)
    say.push(
      tr("p3.say.referral", {
        doctor: govReferral.visit.doctor ?? "—",
        hospital: govReferral.visit.hospitalName ?? "—",
      }),
    );
  if (pkg) say.push(tr("p3.say.package", { amount: inr(pkg.rateInr!) }));
  if (seventyPlus) say.push(tr("p3.say.caveat"));
  if (noCard) say.push(tr("p3.say.noCard"));
  say.push(tr("p3.say.papers", { found: foundCount, total: counted.length }), ...closing);

  return {
    ...base,
    status: "ok",
    procedure: { id: proc.id, name: procName, short: proc.short, side },
    asked: null,
    answers,
    checklist,
    draft,
    caps,
    say,
    facts: collectFacts([...answers, ...(eligibility ? [eligibility] : [])], lang),
  };
}

/** Every fact the answers cite, in order of first use, then the desk numbers. */
function collectFacts(answers: readonly CoverAnswer[], lang: LangCode): FactOut[] {
  const ids: string[] = [];
  for (const a of answers)
    for (const l of a.lines) for (const id of l.facts) if (!ids.includes(id)) ids.push(id);
  for (const id of DESK_FACTS) if (!ids.includes(id)) ids.push(id);
  return ids.map((id) => factOut(id, lang));
}
