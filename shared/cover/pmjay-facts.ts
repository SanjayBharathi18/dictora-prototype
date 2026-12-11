/**
 * The P3 fact base (CH-13.R1, C21): every line tagged [P] (primary source) or [N] (news report) in
 * specs/product/p3-pmjay-karnataka.md, as the research recorded it on 10 Dec 2026. Anything P3 shows as a
 * fact comes from here, with its tag, its date and a link to its source.
 *
 * Nothing tagged [UNVERIFIED] is here, and nothing may be added from such a line: the national TKR package
 * code and rate, the rate for both knees, what the package includes, the pre-authorisation documents, whether
 * TKR is reserved for public hospitals, whether the referral rule binds 70+ cardholders, paid upgrades,
 * whether GST is in the implant caps, and Tamil Nadu's rollout.
 *
 * `asOf` is the date the source gives (`dated: "source"`), to the month when that is all it gives. A source
 * with no date of its own carries the day the research checked it (`dated: "checked"`). Three dates were
 * checked online on 11 Dec 2026: the DHO report, the 97 hospitals and the NPPA extension.
 */

export type FactTag = "P" | "N";

export type Fact = {
  id: string;
  /** What the source says, in English, close to the research's own words. */
  text: string;
  tag: FactTag;
  /** Who published it. */
  source: string;
  sourceUrl: string;
  /** `YYYY-MM` or `YYYY-MM-DD`. */
  asOf: string;
  dated: "source" | "checked";
};

/** The day the research checked the sources that carry no date of their own. */
export const RESEARCH_CHECKED = "2026-12-10";

const PMINDIA =
  "https://www.pmindia.gov.in/en/news_updates/cabinet-approves-health-coverage-to-all-senior-citizens-of-the-age-70-years-and-above-irrespective-of-income-under-ayushman-bharat-pradhan-mantri-jan-arogya-yojana-ab-pm-jay/";
const PIB_70PLUS = "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2346163";
const HINDU_REFERRAL =
  "https://www.thehindu.com/news/national/karnataka/ayushman-bharat-arogya-karnataka-health-dept-considering-relaxing-referral-system-for-certain-procedures/article69851108.ece";
const HINDU_70PLUS =
  "https://www.thehindu.com/news/national/karnataka/those-in-age-group-of-70-and-above-to-get-ab-ark-benefits/article70062029.ece";

const checked = { asOf: RESEARCH_CHECKED, dated: "checked" as const };

export const FACTS: readonly Fact[] = [
  // National rules for everyone aged 70+ (p3 research §1)
  {
    id: "nat-70plus-all",
    text: "Everyone aged 70 or more is covered by PM-JAY regardless of income, with a separate card.",
    tag: "P",
    source: "Union Cabinet (pmindia.gov.in)",
    sourceUrl: PMINDIA,
    asOf: "2024-09-11",
    dated: "source",
  },
  {
    id: "nat-70plus-topup",
    text: "A person aged 70+ whose family is already in PM-JAY gets their own top-up of ₹5 lakh a year; otherwise they are covered for ₹5 lakh a year on a family basis.",
    tag: "P",
    source: "Union Cabinet (pmindia.gov.in)",
    sourceUrl: PMINDIA,
    asOf: "2024-09-11",
    dated: "source",
  },
  {
    id: "nat-70plus-choose",
    text: "CGHS, ECHS and CAPF members must choose one scheme; people with private insurance or ESI stay eligible.",
    tag: "P",
    source: "Union Cabinet (pmindia.gov.in)",
    sourceUrl: PMINDIA,
    asOf: "2024-09-11",
    dated: "source",
  },
  {
    id: "nat-enrol",
    text: "Enrolment is through beneficiary.nha.gov.in or the Ayushman app, with Aadhaar e-KYC; also through Common Service Centres, hospitals, and WhatsApp on +91 72908 23838.",
    tag: "P",
    source: "PIB",
    sourceUrl: PIB_70PLUS,
    ...checked,
  },
  // Karnataka and the 70+ card (§1)
  {
    id: "ka-70plus-notification",
    text: "A Karnataka notification of 17 Sep 2025 extends AB-ArK benefits to everyone aged 70+, with no income ceiling, enrolling through the same app or portal.",
    tag: "N",
    source: "The Hindu",
    sourceUrl: HINDU_70PLUS,
    asOf: "2025-09-17",
    dated: "source",
  },
  {
    id: "ka-70plus-other-schemes",
    text: "These 70+ beneficiaries “cannot enrol under other free medical schemes of the government, barring ESIS”.",
    tag: "N",
    source: "The Hindu",
    sourceUrl: HINDU_70PLUS,
    asOf: "2025-09-17",
    dated: "source",
  },
  {
    id: "ka-70plus-not-accepted",
    text: "In Mar 2026, 2,16,265 cards had been issued in Karnataka, but “hospitals are not accepting these cards”.",
    tag: "N",
    source: "The Hindu",
    sourceUrl:
      "https://www.thehindu.com/news/cities/Mangalore/state-not-implementing-centres-health-scheme-for-senior-citizens-properly-says-mlc/article70754720.ece",
    asOf: "2026-03",
    dated: "source",
  },
  {
    id: "ka-70plus-funding",
    text: "In Aug 2026, the state minister was waiting for the Centre to clarify the funding.",
    tag: "N",
    source: "The Hindu",
    sourceUrl:
      "https://www.thehindu.com/news/cities/Mangalore/government-keen-to-implement-centres-vaya-vandana-scheme-in-state-khader/article71314724.ece",
    asOf: "2026-08",
    dated: "source",
  },
  {
    id: "ka-70plus-dec2026",
    text: "On 10 Dec 2026, 2,39,049 cards had been issued in Karnataka (91,649 in Bengaluru Urban), and cashless treatment was still a struggle.",
    tag: "N",
    source: "Urban Acres",
    sourceUrl: "https://urbanacres.in/karnatakas-senior-health-cov-ua98c11d54c3ebdc1f/",
    asOf: "2026-12-10",
    dated: "source",
  },
  // Karnataka's referral rule (§2)
  {
    id: "ka-reserved-procedures",
    text: "AB-ArK has 1,650 procedures, 294 of them for government hospitals only.",
    tag: "N",
    source: "The Hindu",
    sourceUrl: HINDU_REFERRAL,
    ...checked,
  },
  {
    id: "ka-referral-rule",
    text: "Most other AB-ArK procedures need an online referral from a government facility before a private hospital can treat.",
    tag: "N",
    source: "The Hindu",
    sourceUrl: HINDU_REFERRAL,
    ...checked,
  },
  {
    id: "ka-referral-enforced",
    text: "An official said the referral rule was still enforced in Oct 2026.",
    tag: "N",
    source: "Deccan Herald",
    sourceUrl:
      "https://www.deccanherald.com/india/karnataka/pvt-hospitals-refuse-treatment-under-arogya-karnataka-4178315",
    asOf: "2026-10",
    dated: "source",
  },
  {
    id: "ka-joint-committee",
    text: "Under a Government Order of Sep 2024, a state committee scrutinises knee and hip replacement pre-authorisations and is the “sole authority” for referrals to private hospitals.",
    tag: "N",
    source: "The New Indian Express",
    sourceUrl:
      "https://www.newindianexpress.com/cities/bengaluru/2024/Sep/30/now-knee-hip-replacements-under-ayushman-bharat-arogya-karnataka",
    asOf: "2024-09",
    dated: "source",
  },
  {
    id: "ka-pilot-no-referral",
    text: "A one-year pilot from Feb 2026 lets four Bengaluru private hospitals (St John's, Ramaiah Memorial, KIMS, Dr B.R. Ambedkar Medical College) treat AB-ArK patients without a referral, including reserved procedures, at no charge to the patient.",
    tag: "N",
    source: "The Times of India",
    sourceUrl:
      "https://timesofindia.indiatimes.com/city/bengaluru/karnataka-eases-ayushman-bharatarogya-karnataka-referral-rules-at-four-bengaluru-private-hospitals/articleshow/128433226.cms",
    asOf: "2026-02",
    dated: "source",
  },
  // The knee and hip packages (§3)
  {
    id: "nat-tkr-covered",
    text: "Total knee replacement, primary and revision, is covered under Orthopaedics (a Lok Sabha reply of 5 Dec 2025).",
    tag: "N",
    source: "Outlook Money",
    sourceUrl:
      "https://www.outlookmoney.com/personal-finance/is-knee-replacement-covered-under-ayushman-bharat-yojana-this-is-what-govt-says",
    asOf: "2025-12-05",
    dated: "source",
  },
  {
    id: "ka-joint-packages",
    text: "The AB-ArK package for a total knee replacement is ₹65,000, and for a total hip replacement ₹1 lakh.",
    tag: "N",
    source: "The New Indian Express",
    sourceUrl:
      "https://www.newindianexpress.com/states/karnataka/2025/Aug/01/karnataka-to-fully-fund-joint-surgeries-in-government-hospitals",
    asOf: "2025-08-01",
    dated: "source",
  },
  {
    id: "nat-reserved-expansion",
    text: "From 1 Dec 2026, NHA plans to expand the packages reserved for public hospitals from 23 to 112, with states deciding; the status of knee replacement is not known.",
    tag: "N",
    source: "The New Indian Express",
    sourceUrl:
      "https://www.newindianexpress.com/lifestyle/health/2026/Nov/18/centre-plans-to-expand-pm-jay-for-public-hospitals-add-89-additional-treatment-packages",
    asOf: "2026-11-18",
    dated: "source",
  },
  {
    id: "nppa-knee-caps",
    text: "NPPA caps the prices of knee implants (femoral, tibial, insert, patella and revision components).",
    tag: "P",
    source: "NPPA",
    sourceUrl: "https://nppa.gov.in/en/medicaldevices-2",
    ...checked,
  },
  {
    id: "nppa-caps-extended",
    text: "The knee-implant price caps were extended to 15 Jan 2027, by an order of 13 Nov 2026.",
    tag: "N",
    source: "Medical Dialogues",
    sourceUrl:
      "https://medicaldialogues.in/news/industry/pharma/nppa-extends-knee-implant-price-caps-until-january-2027-183347",
    asOf: "2026-11-16",
    dated: "source",
  },
  // Checking a hospital, and who helps (§4)
  {
    id: "nat-empanelment-search",
    text: "Empanelled hospitals can be searched on hospitals.pmjay.gov.in by state, district, speciality (such as “SB-Orthopaedics” or “JR-Joint Replacement”) and name; the list also shows suspended hospitals.",
    tag: "P",
    source: "NHA hospital search",
    sourceUrl: "https://hospitals.pmjay.gov.in/Search/empnlWorkFlow.htm?actionFlag=ViewRegisteredHosptlsNew",
    ...checked,
  },
  {
    id: "nat-helpline",
    text: "The 14555 helpline runs 24×7.",
    tag: "P",
    source: "PIB",
    sourceUrl: PIB_70PLUS,
    ...checked,
  },
  {
    id: "nat-arogya-mitra",
    text: "Pradhan Mantri Arogya Mitras at empanelled hospitals “assist beneficiaries with identification, admission and coordination”.",
    tag: "P",
    source: "PIB",
    sourceUrl: PIB_70PLUS,
    ...checked,
  },
  {
    id: "ka-sast-helpline",
    text: "Karnataka's SAST helpline is 1800 425 8330, and 104 is toll-free. The AB-ArK hospital list on the state site needs a login.",
    tag: "P",
    source: "Arogya Karnataka",
    sourceUrl: "https://arogya.karnataka.gov.in/Forms/Contact.aspx",
    ...checked,
  },
  // Out-of-pocket costs (§5)
  {
    id: "nat-cashless",
    text: "PM-JAY is cashless, “eliminating the need for out-of-pocket payments”, and covers up to 3 days before and 15 days after hospitalisation, including diagnostics and medicines.",
    tag: "P",
    source: "PIB",
    sourceUrl: "https://www.pib.gov.in/PressNoteDetails.aspx?NoteId=153181&ModuleId=3",
    ...checked,
  },
  {
    id: "ka-free-dho",
    text: "A District Health Officer said private hospitals must give treatment covered by the scheme free of cost, and money collected illegally will be refunded.",
    tag: "N",
    source: "Mangalore Today",
    sourceUrl:
      "https://www.mangaloretoday.com/main/Mangaluru-Private-hospitals-cannot-charge-extra-for-Ayushman-Bharat-treatments-says-DHO.html",
    asOf: "2026-10-28",
    dated: "source",
  },
  {
    id: "ka-penalised",
    text: "Karnataka's Health Department has penalised 97 private hospitals since 2018 for collecting excess amounts.",
    tag: "N",
    source: "Medical Buyer",
    sourceUrl:
      "https://medicalbuyer.co.in/karnataka-penalizes-97-hospitals-for-collecting-excess-sum-under-ab-pmjay-ark/",
    asOf: "2026-11-11",
    dated: "source",
  },
  // The package list (§6)
  {
    id: "ka-hbp2022-portability",
    text: "Karnataka uses its own AB-ArK list of 1,650 procedures at 2018 rates; a Government Order of 9 Dec 2026 adopts HBP-2022 for portability and keeps the 294 reserved procedures out.",
    tag: "N",
    source: "The Hindu",
    sourceUrl:
      "https://www.thehindu.com/news/national/karnataka/karnataka-issues-go-allowing-portability-of-ab-ark-benefits-for-patients-seeking-treatment-outside-state/article71796125.ece",
    asOf: "2026-12-09",
    dated: "source",
  },
  // Tamil Nadu, for reference only: P3 answers for Karnataka (§7)
  {
    id: "tn-70plus-go",
    text: "Tamil Nadu: a Government Order of 16 Nov 2026 created a state scheme for everyone aged 70+, following the PM-JAY extension.",
    tag: "N",
    source: "The Times of India",
    sourceUrl:
      "https://timesofindia.indiatimes.com/city/chennai/tn-clears-health-cover-for-all-aged-70-and-above-without-income-ceiling/articleshow/136169269.cms",
    asOf: "2026-11-16",
    dated: "source",
  },
];

const BY_ID = new Map(FACTS.map((f) => [f.id, f]));

/** A fact by id. Throws on an unknown id, so a typo in the rules fails its tests instead of citing nothing. */
export function fact(id: string): Fact {
  const f = BY_ID.get(id);
  if (!f) throw new Error(`unknown P3 fact: ${id}`);
  return f;
}

/** NPPA knee-implant price caps [P] (research §3), in rupees as the notification prints them. */
export const KNEE_IMPLANT_CAPS: readonly { component: string; capInr: number }[] = [
  { component: "Femoral, cobalt-chromium", capInr: 32063.79 },
  { component: "Femoral, titanium or oxidised zirconium", capInr: 51562.94 },
  { component: "Femoral, high-flex", capInr: 34419.66 },
  { component: "Tibial, cobalt-chromium", capInr: 22613.69 },
  { component: "Tibial, titanium or oxidised zirconium", capInr: 32316.68 },
  { component: "Insert", capInr: 12711.05 },
  { component: "Patella", capInr: 5443.79 },
  { component: "Revision femoral", capInr: 83546.87 },
  { component: "Revision tibial", capInr: 41553.82 },
];

/**
 * Where she is sent, every time (P3.6): the hospital's Arogya Mitra desk, Karnataka's SAST helpline and the
 * national 14555 [P]. The numbers go into phrases as variables, so they survive translation (C5).
 */
export const DESK = {
  sast: "1800 425 8330",
  helpline: "14555",
  whatsapp: "+91 72908 23838",
} as const;

/** Numbers the answers quote, each from the fact named beside it. */
export const NUMBERS = {
  cardsMar2026: 216265, // ka-70plus-not-accepted
  cardsDec2026: 239049, // ka-70plus-dec2026
  cardsBengaluruUrban: 91649, // ka-70plus-dec2026
  proceduresTotal: 1650, // ka-reserved-procedures
  proceduresReserved: 294, // ka-reserved-procedures
  daysBefore: 3, // nat-cashless
  daysAfter: 15, // nat-cashless
  hospitalsPenalised: 97, // ka-penalised
  penalisedSince: 2018, // ka-penalised
  topUpLakh: 5, // nat-70plus-topup
} as const;

/** Dates the answers quote. */
export const DATES = {
  cardsMar2026: "2026-03",
  funding: "2026-08",
  cardsDec2026: "2026-12-10",
  pilotFrom: "2026-02",
  referralEnforced: "2026-10",
  reservedFrom: "2026-12-01",
  capsUntil: "2027-01-15",
  karnatakaNotification: "2025-09-17",
} as const;
