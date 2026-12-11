import { findDrugs } from "../clinical/match.ts";
import { normalizeForRules, phraseRe } from "./phrases.ts";

/**
 * Medicine words in her question (CH-12.R3.2): the classes people say instead of names ("blood thinner",
 * "BP tablet", "இரத்தம் உறைதல் மாத்திரை", "dard ki goli"), and names, typed or in an Indian script
 * ("அபிக்சபான்", "डोलो"). The templates use them to pick her prescription rows; the forward uses them to
 * find the visit a question is about. Pure functions.
 */

export const DRUG_CLASS_IDS = [
  "blood_thinner",
  "pain",
  "bp",
  "sugar",
  "acidity",
  "calcium",
  "antibiotic",
  "cholesterol",
  "thyroid",
] as const;
export type DrugClassId = (typeof DRUG_CLASS_IDS)[number];

export type MedicineTerms = {
  /** Classes named ("blood thinner"). */
  classes: DrugClassId[];
  /** Generic names named, lower case ("apixaban", "paracetamol"). */
  names: string[];
};

const r = String.raw;

/** Tablet words, in English letters and in Indian scripts. */
const TABLET_ROMAN = [
  r`tablets?`,
  r`tabs?`,
  r`pills?`,
  r`medicines?`,
  r`medication`,
  r`capsules?`,
  r`injection`,
  r`goli(?:yan|yaan)?`,
  r`dawa(?:i)?`,
  r`davai`,
  r`golya`,
  r`aushadh\w*`,
  r`oshudh`,
  r`osudh`,
  r`maatre`,
  r`mathre`,
  r`mathra`,
  r`maatra`,
  r`mandu`,
  r`mathirai`,
  r`maathirai`,
  r`marundh?u`,
  r`marunthu`,
];
const TABLET_NATIVE = [
  "गोली",
  "गोलियां",
  "गोलियाँ",
  "दवा",
  "दवाई",
  "टैबलेट",
  "गोळी",
  "गोळ्या",
  "औषध",
  "ওষুধ",
  "ট্যাবলেট",
  "বড়ি",
  "ಮಾತ್ರೆ",
  "ಔಷಧ",
  "మాత్ర",
  "మందు",
  "టాబ్లెట్",
  "மாத்திரை",
  "மருந்து",
  "டேப்லெட்",
];
/** "Take", for "when do I take my BP", "BP leni hai", "சர்க்கரை எப்போ சாப்பிட". */
const TAKE_ROMAN = [
  r`take`,
  r`taking`,
  r`leni`,
  r`lena`,
  r`gheu`,
  r`ghyaychi`,
  r`vesuko\w*`,
  r`teesuko\w*`,
  r`saapida\w*`,
  r`sapida\w*`,
];
const TAKE_NATIVE = [
  "लेनी",
  "लेना",
  "लूँ",
  "लूं",
  "घ्याय",
  "घेऊ",
  "খাব",
  "নেব",
  "ತೆಗೆದುಕೊ",
  "ತಗೊ",
  "వేసుకో",
  "తీసుకో",
  "சாப்பிட",
  "எடுத்துக்க",
];
const anyOf = (roman: string[], native: string[]) =>
  `(?:(?<![a-z])(?:${roman.join("|")})(?![a-z])|${native.join("|")})`;
const TAB = anyOf(TABLET_ROMAN, TABLET_NATIVE);
const TAKE = anyOf(TAKE_ROMAN, TAKE_NATIVE);

type ClassDef = {
  /** In English, as said to a doctor. */
  label: string;
  /** Generic names in the class, lower case: a prescription row whose name contains one belongs to it. */
  members: string[];
  /** Words that name the class on their own ("blood thinner", "painkiller"). */
  names: { roman: string[]; native: string[] };
  /** Words that name it only next to a tablet word ("BP" + "tablet", "சர்க்கரை" + "மாத்திரை"). */
  keys: { roman: string[]; native: string[] };
};

const CLASSES: Record<DrugClassId, ClassDef> = {
  blood_thinner: {
    label: "blood thinner",
    members: [
      "apixaban",
      "rivaroxaban",
      "enoxaparin",
      "heparin",
      "warfarin",
      "dabigatran",
      "aspirin",
      "clopidogrel",
      "acenocoumarol",
      "ticagrelor",
      "prasugrel",
    ],
    names: {
      roman: [
        r`blood\s*thinn\w*`,
        r`thinn(?:er|ing)\s*(?:tablet|pill|medicine|injection)`,
        r`anti\s*coagulants?`,
        r`anti\s*platelets?`,
        r`clot(?:ting)?\s*(?:tablet|pill|medicine|injection)`,
        r`(?:tablet|medicine|pill|injection)\s*for\s*(?:the\s*)?(?:blood\s*)?clot`,
        r`(?:khoon|khun|rakt)\s*(?:ko\s*)?patla`,
        r`i?ratha?m?\s*(?:urai|kattee|meli)`,
        r`raktam?\s*(?:palucha|gadda)`,
        r`rakta\s*(?:telu|heppu)`,
        r`rokto\s*(?:patla|jomat)`,
        r`rakt\s*patal`,
      ],
      native: [
        r`(?:खून|रक्त)\s*(?:को\s*)?पतला`,
        r`(?:खून|रक्त)\s*(?:का|के)\s*थक्क`,
        r`रक्त\s*पातळ`,
        r`रक्ताच्या\s*गुठळ`,
        r`রক্ত\s*(?:পাতলা|জমাট)`,
        r`ರಕ್ತ\s*(?:ತೆಳು|ಹೆಪ್ಪು)`,
        r`రక్త(?:ం)?\s*(?:పలుచ|గడ్డ)`,
        r`ரத்த(?:ம்|த்தை)?\s*(?:உறை|கட்டி|மெலி|மெல்லி|நீர்த்)`,
      ],
    },
    keys: { roman: [], native: [] },
  },
  pain: {
    label: "pain tablet",
    members: [
      "paracetamol",
      "acetaminophen",
      "diclofenac",
      "ibuprofen",
      "aceclofenac",
      "tramadol",
      "naproxen",
      "etoricoxib",
      "nimesulide",
      "mefenamic",
      "ketorolac",
      "tapentadol",
    ],
    names: {
      roman: [r`pain\s*killers?`, r`painkillers?`, r`analgesics?`, r`pain\s*reliev\w*`],
      native: [r`दर्द\s*निवारक`, r`வலி\s*நிவாரண`, r`నొప్పి\s*నివారణ`, r`ನೋವು\s*ನಿವಾರಕ`, r`ব্যথানাশক`, r`वेदनाशामक`],
    },
    keys: {
      roman: ["pain", "dard", "vali", "noppi", "novu", "novina", "byatha", "byathar", "dukhnyachi", "vedana"],
      native: ["दर्द", "வலி", "నొప్పి", "ನೋವ", "ব্যথা", "दुखण्या", "वेदन"],
    },
  },
  bp: {
    label: "BP tablet",
    members: [
      "amlodipine",
      "telmisartan",
      "losartan",
      "olmesartan",
      "ramipril",
      "enalapril",
      "metoprolol",
      "atenolol",
      "bisoprolol",
      "nebivolol",
      "hydralazine",
      "clonidine",
      "chlorthalidone",
      "hydrochlorothiazide",
      "cilnidipine",
      "nifedipine",
      "prazosin",
      "amiloride",
    ],
    names: { roman: [r`anti\s*hypertensives?`], native: [] },
    keys: {
      roman: ["bp", r`b\s*p`, r`blood\s*pressure`, "pressure", "hypertension", "raktapotu", "presar"],
      native: [
        "बीपी",
        r`बी\s*पी`,
        r`ब्लड\s*प्रेशर`,
        "प्रेशर",
        "रक्तचाप",
        "रक्तदाब",
        "பிபி",
        r`ரத்த\s*அழுத்த`,
        "பிரஷர்",
        "బీపీ",
        "రక్తపోటు",
        "ప్రెషర్",
        "ಬಿಪಿ",
        "ರಕ್ತದೊತ್ತಡ",
        "ಪ್ರೆಶರ್",
        "বিপি",
        "প্রেসার",
        "রক্তচাপ",
      ],
    },
  },
  sugar: {
    label: "sugar tablet",
    members: [
      "metformin",
      "glimepiride",
      "gliclazide",
      "glipizide",
      "sitagliptin",
      "vildagliptin",
      "teneligliptin",
      "dapagliflozin",
      "empagliflozin",
      "pioglitazone",
      "voglibose",
      "insulin",
    ],
    names: { roman: [r`anti\s*diabetics?`], native: [] },
    keys: {
      roman: ["sugar", "shugar", "diabetes", "diabetic", "sakkarai", "sakarai", "chakkera"],
      native: [
        "शुगर",
        "डायबिटीज़",
        "डायबिटीज",
        "डायबिटीस",
        "मधुमेह",
        "சர்க்கரை",
        "சுகர்",
        "நீரிழிவு",
        "டயாபடீஸ்",
        "షుగర్",
        "చక్కెర",
        "మధుమేహ",
        "ಶುಗರ್",
        "ಸಕ್ಕರೆ",
        "ಮಧುಮೇಹ",
        "সুগার",
        "ডায়াবেটিস",
        "মধুমেহ",
      ],
    },
  },
  acidity: {
    label: "gas tablet",
    members: [
      "pantoprazole",
      "omeprazole",
      "rabeprazole",
      "esomeprazole",
      "lansoprazole",
      "ranitidine",
      "famotidine",
      "sucralfate",
      "antacid",
    ],
    names: { roman: [r`antacids?`], native: [] },
    keys: {
      roman: ["gas", "gastric", "acidity", "acid", "stomach", "vayu", "vaayu"],
      native: [
        "गैस",
        "एसिडिटी",
        "पेट",
        "गॅस",
        "पित्त",
        "अॅसिडिटी",
        "ॲसिडिटी",
        "पोट",
        "গ্যাস",
        "অম্বল",
        "অ্যাসিডিটি",
        "পেট",
        "ಗ್ಯಾಸ್",
        "ಆಸಿಡಿಟಿ",
        "ಹೊಟ್ಟೆ",
        "గ్యాస్",
        "ఎసిడిటీ",
        "కడుపు",
        "வாயு",
        "கேஸ்",
        "அசிடிட்டி",
        "வயிற்று",
        "வயிறு",
      ],
    },
  },
  calcium: {
    label: "calcium tablet",
    members: ["calcium", "vitamin d", "cholecalciferol"],
    names: {
      roman: [r`calcium`, r`vitamin\s*d`, r`kalsiyam`],
      native: [
        "कैल्शियम",
        "कैल्सियम",
        "कॅल्शियम",
        "कॅल्सियम",
        "ক্যালসিয়াম",
        "ಕ್ಯಾಲ್ಸಿಯಂ",
        "ಕ್ಯಾಲ್ಷಿಯಂ",
        "కాల్షియం",
        "కాల్సియం",
        "கால்சியம்",
        "கால்ஷியம்",
      ],
    },
    keys: { roman: [], native: [] },
  },
  antibiotic: {
    label: "antibiotic",
    members: [
      "amoxicillin",
      "ampicillin",
      "azithromycin",
      "clarithromycin",
      "cefixime",
      "cefpodoxime",
      "ceftriaxone",
      "cefuroxime",
      "ciprofloxacin",
      "levofloxacin",
      "ofloxacin",
      "doxycycline",
      "nitrofurantoin",
      "metronidazole",
      "linezolid",
    ],
    names: {
      roman: [r`anti\s*biotics?`],
      native: [
        "एंटीबायोटिक",
        "एंटीबॉयोटिक",
        "अँटिबायोटिक",
        "अँटीबायोटिक",
        "অ্যান্টিবায়োটিক",
        "ಆಂಟಿಬಯೋಟಿಕ್",
        "ಆ್ಯಂಟಿಬಯೋಟಿಕ್",
        "యాంటీబయాటిక్",
        "ஆன்டிபயாடிக்",
        "ஆண்டிபயாடிக்",
      ],
    },
    keys: { roman: [], native: [] },
  },
  cholesterol: {
    label: "cholesterol tablet",
    members: ["atorvastatin", "rosuvastatin", "simvastatin"],
    names: { roman: [r`statins?`], native: [] },
    keys: {
      roman: ["cholesterol", "cholestrol"],
      native: ["कोलेस्ट्रॉल", "कोलेस्ट्रोल", "कोलेस्टेरॉल", "কোলেস্টেরল", "ಕೊಲೆಸ್ಟ್ರಾಲ್", "కొలెస్ట్రాల్", "கொலஸ்ட்ரால்", "கொழுப்பு"],
    },
  },
  thyroid: {
    label: "thyroid tablet",
    members: ["levothyroxine", "thyroxine"],
    names: {
      roman: [r`thyroid`, r`thyroxine`],
      native: ["थायराइड", "थायरॉइड", "थायरॉईड", "থাইরয়েড", "ಥೈರಾಯ್ಡ್", "థైరాయిడ్", "தைராய்டு"],
    },
    keys: { roman: [], native: [] },
  },
};

/**
 * A key word with a tablet word near it (up to two words between, either order: "BP tablet", "tablet for
 * BP", "dard ki goli"), or "take" right by it (one word between: "take my BP", "BP leni hai").
 */
const nearTablet = (keys: ClassDef["keys"]): RegExp | null => {
  if (!keys.roman.length && !keys.native.length) return null;
  const key = [
    ...(keys.roman.length ? [`(?<![a-z])(?:${keys.roman.join("|")})`] : []),
    ...(keys.native.length ? [`(?:${keys.native.join("|")})`] : []),
  ].join("|");
  const gap2 = r`\S*(?:\s+\S+){0,2}?\s*`;
  const gap1 = r`\S*(?:\s+\S+)?\s*`;
  const src = [
    `(?:${key})${gap2}${TAB}`,
    `${TAB}${gap2}(?:${key})`,
    `(?:${key})${gap1}${TAKE}`,
    `${TAKE}${gap1}(?:${key})`,
  ].join("|");
  return new RegExp(src.normalize("NFKC"), "u");
};

const CLASS_RULES = DRUG_CLASS_IDS.map((id) => ({
  id,
  names: phraseRe(CLASSES[id].names.roman, CLASSES[id].names.native),
  near: nearTablet(CLASSES[id].keys),
}));

/** Brands that are not in the formulary, with their generic. */
const BRANDS: Record<string, string> = {
  eliquis: "apixaban",
  apigat: "apixaban",
  xarelto: "rivaroxaban",
  clexane: "enoxaparin",
  ecosprin: "aspirin",
  clopilet: "clopidogrel",
  acitrom: "acenocoumarol",
  shelcal: "calcium",
  ultracet: "tramadol",
};

/** Names in Indian scripts, as people write them, with their generic. */
const SCRIPT_NAMES: Record<string, string[]> = {
  apixaban: [
    "அபிக்சபான்",
    "அபிக்ஸபான்",
    "அபிக்சாபன்",
    "அபிக்சாபான்",
    "एपिक्साबान",
    "अपिक्साबान",
    "अॅपिक्साबान",
    "ఎపిక్సాబాన్",
    "అపిక్సాబాన్",
    "ಅಪಿಕ್ಸಾಬಾನ್",
    "ಎಪಿಕ್ಸಾಬಾನ್",
    "অ্যাপিক্সাবান",
    "এপিক্সাবান",
  ],
  paracetamol: [
    "பாராசிட்டமால்",
    "பாரசிட்டமால்",
    "பாராசிடமால்",
    "பாராசிட்டமோல்",
    "டோலோ",
    "पैरासिटामोल",
    "पेरासिटामोल",
    "पॅरासिटामॉल",
    "पॅरासिटामोल",
    "डोलो",
    "పారాసిటమాల్",
    "పారాసెటమాల్",
    "డోలో",
    "ಪ್ಯಾರಸಿಟಮಾಲ್",
    "ಪ್ಯಾರಾಸಿಟಮಾಲ್",
    "ಡೋಲೋ",
    "প্যারাসিটামল",
    "প্যারাসিটামোল",
    "ডোলো",
  ],
  diclofenac: [
    "டைக்ளோஃபெனாக்",
    "டைக்ளோபெனாக்",
    "டைக்ளோபினாக்",
    "डाइक्लोफेनाक",
    "डायक्लोफेनाक",
    "డైక్లోఫెనాక్",
    "ಡೈಕ್ಲೋಫೆನಾಕ್",
    "ডাইক্লোফেনাক",
  ],
  pantoprazole: [
    "பான்டோபிரசோல்",
    "பேன்டோபிரசோல்",
    "பான்டோப்ரசோல்",
    "पैंटोप्राजोल",
    "पेंटोप्राजोल",
    "पॅन्टोप्राझोल",
    "పాంటోప్రజోల్",
    "ಪ್ಯಾಂಟೋಪ್ರಜೋಲ್",
    "প্যান্টোপ্রাজোল",
  ],
  metformin: [
    "மெட்ஃபார்மின்",
    "மெட்பார்மின்",
    "मेटफॉर्मिन",
    "मेटफोर्मिन",
    "మెట్‌ఫార్మిన్",
    "ಮೆಟ್‌ಫಾರ್ಮಿನ್",
    "মেটফরমিন",
    "মেটফর্মিন",
  ],
  amlodipine: [
    "அம்லோடிபின்",
    "அம்லோடிபைன்",
    "एम्लोडिपिन",
    "एम्लोडिपाइन",
    "अॅम्लोडिपिन",
    "ఆమ్లోడిపిన్",
    "అమ్లోడిపిన్",
    "ಅಮ್ಲೋಡಿಪಿನ್",
    "ಆಮ್ಲೋಡಿಪಿನ್",
    "অ্যামলোডিপিন",
    "এমলোডিপিন",
  ],
  tramadol: ["டிரமடால்", "ட்ராமடால்", "ट्रामाडोल", "ट्रॅमाडोल", "ట్రామడాల్", "ಟ್ರಾಮಡಾಲ್", "ট্রামাডল"],
};

const MEMBER_NAMES = [...new Set(DRUG_CLASS_IDS.flatMap((id) => CLASSES[id].members))];
const ROMAN_NAMES: [string, RegExp][] = [
  ...MEMBER_NAMES.map((n): [string, RegExp] => [n, phraseRe([n.replace(/ /g, r`\s*`) + "(?![a-z])"])]),
  ...Object.entries(BRANDS).map(([b, n]): [string, RegExp] => [n, phraseRe([b + "(?![a-z])"])]),
];
const SCRIPT_RULES: [string, RegExp][] = Object.entries(SCRIPT_NAMES).map(([n, words]) => [
  n,
  phraseRe([], words.map(normalizeForRules)),
]);

/** The classes a question names, in any language. */
export function classesIn(text: string): DrugClassId[] {
  const t = normalizeForRules(text);
  if (!t) return [];
  return CLASS_RULES.filter((c) => c.names.test(t) || (c.near?.test(t) ?? false)).map((c) => c.id);
}

/** Generic names a question names: formulary names and brands, other known names, names in Indian scripts. */
export function namesIn(text: string): string[] {
  const t = normalizeForRules(text);
  if (!t) return [];
  const found = new Set<string>();
  // Exact formulary hits only: the fuzzy fallback reads "pain" as the brand "Pan".
  for (const h of findDrugs(t)) if (h.score === 1) found.add(h.entry.generic.toLowerCase());
  for (const [n, re] of ROMAN_NAMES) if (re.test(t)) found.add(n);
  for (const [n, re] of SCRIPT_RULES) if (re.test(t)) found.add(n);
  return [...found];
}

export function medicineTerms(text: string): MedicineTerms {
  return { classes: classesIn(text), names: namesIn(text) };
}

export const hasMedicine = (terms: MedicineTerms): boolean =>
  terms.classes.length > 0 || terms.names.length > 0;

/** The class a medicine belongs to, from any of its names ("Apixaban 2.5", "Dolo 650"). */
export function classOf(name: string): DrugClassId | null {
  const hay = [name.toLowerCase(), ...namesIn(name)].join(" | ");
  return DRUG_CLASS_IDS.find((id) => CLASSES[id].members.some((m) => hay.includes(m))) ?? null;
}

export const classLabel = (id: DrugClassId): string => CLASSES[id].label;
export const classMembers = (id: DrugClassId): readonly string[] => CLASSES[id].members;

/** Does a prescription row (any of its names) match what she asked about, by name or by class? */
export function rxMatches(
  rx: { generic?: string | null; drugSpoken?: string | null; brand?: string | null },
  terms: MedicineTerms,
): boolean {
  const own = [rx.generic, rx.drugSpoken, rx.brand].filter((s): s is string => !!s);
  if (!own.length || !hasMedicine(terms)) return false;
  const hay = [...own.map((s) => s.toLowerCase()), ...own.flatMap(namesIn)].join(" | ");
  if (terms.names.some((n) => hay.includes(n))) return true;
  return terms.classes.some((c) => CLASSES[c].members.some((m) => hay.includes(m)));
}
