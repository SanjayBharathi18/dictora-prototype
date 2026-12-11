import { FORMULARY } from "../clinical/formulary.ts";
import { findDrugs } from "../clinical/match.ts";
import type { Chunk } from "./chunks.ts";

/**
 * Retrieval for "Ask the record" (CH-10.R5.2): which chunks of her record answer a question, by keyword plus
 * synonym scoring, with no external service. A question in any of our 7 languages, typed or said:
 *
 *   words       NFKC, lower case, a light English stemmer ("bleeding" = "bleed"), Indic words by prefix
 *               (Tamil "வயிற்றில்" finds "வயிறு"), stopwords out (English, Hindi, Tamil, romanised)
 *   concepts    small synonym clusters in English, romanised Hindi and Tamil, and the six scripts: "GI" finds
 *               "stomach", "gastritis", "acidity", "வயிறு", "पेट"
 *   drugs       a brand is its generic (Voveran = diclofenac); a class finds its members ("painkiller",
 *               "NSAID" → diclofenac, ibuprofen …; "blood thinner" → aspirin, apixaban …)
 *   ranking     BM25-like, one score per concept (its best term), synonyms at 0.7, a boost for chunks that
 *               match more of the question's concepts, and confirmed note fields slightly above transcript
 *
 * Pure.
 */

const SYNONYM_WEIGHT = 0.7;
const K1 = 1.2;
const B = 0.75;

/** Clusters of words that mean the same for retrieval. One word, one token each. */
const CONCEPTS: Record<string, readonly string[]> = {
  gi: [
    "gi",
    "gastrointestinal",
    "stomach",
    "gastric",
    "gastritis",
    "abdomen",
    "abdominal",
    "acidity",
    "ulcer",
    "peptic",
    "burning",
    "heartburn",
    "dyspepsia",
    "indigestion",
    "melena",
    "melaena",
    "pet",
    "pait",
    "vayiru",
    "पेट",
    "पोट",
    "வயிறு",
    "ಹೊಟ್ಟೆ",
    "కడుపు",
    "পেট",
    "जलन",
    "எரிச்சல்",
    "எரியுது",
    "ಉರಿ",
    "మంట",
    "জ্বালা",
    "जळजळ",
  ],
  bleeding: [
    "bleed",
    "bleeding",
    "blood",
    "haemorrhage",
    "hemorrhage",
    "haematemesis",
    "hematemesis",
    "melena",
    "melaena",
    "khoon",
    "khun",
    "rakt",
    "ratham",
    "raththam",
    "खून",
    "रक्त",
    "ரத்தம்",
    "இரத்தம்",
    "ரத்தப்போக்கு",
    "ರಕ್ತ",
    "రక్తం",
    "রক্ত",
  ],
  knee: [
    "knee",
    "joint",
    "osteoarthritis",
    "arthritis",
    "oa",
    "ghutna",
    "ghutne",
    "muzhangal",
    "घुटना",
    "घुटने",
    "घुटनों",
    "முழங்கால்",
    "ಮೊಣಕಾಲು",
    "ಮಂಡಿ",
    "మోకాలు",
    "మోకాలి",
    "হাঁটু",
    "गुडघा",
    "गुडघे",
  ],
  pain: ["pain", "ache", "painful", "dard", "vali", "दर्द", "வலி", "ನೋವು", "నొప్పి", "ব্যথা", "वेदना"],
  diabetes: [
    "diabetes",
    "diabetic",
    "sugar",
    "glucose",
    "hba1c",
    "a1c",
    "dm",
    "t2dm",
    "glycaemic",
    "glycemic",
    "madhumeh",
    "sakkarai",
    "शुगर",
    "मधुमेह",
    "डायबिटीज",
    "சர்க்கரை",
    "சுகர்",
    "நீரிழிவு",
    "ಸಕ್ಕರೆ",
    "ಮಧುಮೇಹ",
    "చక్కెర",
    "షుగర్",
    "మధుమేహం",
    "সুগার",
    "ডায়াবেটিস",
    "মধুমেহ",
    "साखर",
  ],
  bp: [
    "bp",
    "hypertension",
    "htn",
    "pressure",
    "बीपी",
    "रक्तचाप",
    "रक्तदाब",
    "பிபி",
    "அழுத்தம்",
    "ಬಿಪಿ",
    "ರಕ್ತದೊತ್ತಡ",
    "బీపీ",
    "రక్తపోటు",
    "বিপি",
    "রক্তচাপ",
  ],
  swelling: [
    "swelling",
    "swell",
    "swollen",
    "oedema",
    "edema",
    "sujan",
    "सूजन",
    "सूज",
    "வீக்கம்",
    "வீங்கி",
    "வீங்கினா",
    "ಊತ",
    "వాపు",
    "ফোলা",
  ],
  allergy: [
    "allergy",
    "allergic",
    "allergies",
    "rash",
    "sulfa",
    "sulpha",
    "एलर्जी",
    "ஒவ்வாமை",
    "அலர்ஜி",
    "ಅಲರ್ಜಿ",
    "అలెర్జీ",
    "অ্যালার্জি",
    "अॅलर्जी",
  ],
  medicine: [
    "medicine",
    "medicines",
    "medication",
    "drug",
    "tablet",
    "capsule",
    "prescribed",
    "prescription",
    "dawai",
    "dawa",
    "goli",
    "marundhu",
    "mathirai",
    "दवा",
    "दवाई",
    "गोली",
    "மருந்து",
    "மாத்திரை",
    "ಔಷಧ",
    "ಮಾತ್ರೆ",
    "మందు",
    "మాత్ర",
    "ওষুধ",
    "औषध",
    "गोळी",
  ],
  surgery: [
    "surgery",
    "operation",
    "replacement",
    "arthroplasty",
    "tkr",
    "ऑपरेशन",
    "सर्जरी",
    "ஆபரேஷன்",
    "அறுவை",
    "ಶಸ್ತ್ರಚಿಕಿತ್ಸೆ",
    "ಆಪರೇಷನ್",
    "ఆపరేషన్",
    "శస్త్రచికిత్స",
    "অপারেশন",
    "অস্ত্রোপচার",
    "शस्त्रक्रिया",
  ],
  imaging: [
    "xray",
    "x-ray",
    "radiograph",
    "scan",
    "mri",
    "ultrasound",
    "usg",
    "एक्सरे",
    "एक्स-रे",
    "எக்ஸ்ரே",
    "ಎಕ್ಸ್‌ರೇ",
    "ఎక్స్‌రే",
    "এক্স-রে",
  ],
  fever: ["fever", "temperature", "bukhar", "बुखार", "காய்ச்சல்", "ಜ್ವರ", "జ్వరం", "জ্বর", "ताप"],
  breath: [
    "breath",
    "breathless",
    "breathlessness",
    "dyspnoea",
    "dyspnea",
    "saans",
    "सांस",
    "மூச்சு",
    "ಉಸಿರು",
    "ఊపిరి",
    "শ্বাস",
    "श्वास",
  ],
  kidney: [
    "kidney",
    "renal",
    "creatinine",
    "ckd",
    "किडनी",
    "गुर्दा",
    "சிறுநீரகம்",
    "கிட்னி",
    "ಮೂತ್ರಪಿಂಡ",
    "కిడ్నీ",
    "কিডনি",
    "मूत्रपिंड",
  ],
  heart: ["heart", "cardiac", "angina", "ecg", "echo", "दिल", "हृदय", "இதயம்", "ಹೃದಯ", "గుండె", "হৃদয়"],
  stop: [
    "stop",
    "stopped",
    "discontinue",
    "discontinued",
    "avoid",
    "band",
    "बंद",
    "நிறுத்து",
    "நிறுத்த",
    "ನಿಲ್ಲಿಸು",
    "ఆపు",
    "বন্ধ",
  ],
  vomit: ["vomit", "vomiting", "nausea", "ulti", "उल्टी", "வாந்தி", "ವಾಂತಿ", "వాంతి", "বমি"],
  referral: ["referral", "refer", "referred", "opinion", "orthopaedics", "orthopedics", "orthopaedic"],
};

/** Drug classes a question may name, and the formulary classes they cover. */
const CLASS_WORDS: Record<string, readonly string[]> = {
  nsaid: ["nsaid"],
  painkiller: ["nsaid", "opioid"],
  analgesic: ["nsaid", "opioid"],
  ppi: ["ppi", "gi_protectant"],
  antacid: ["ppi", "gi_protectant"],
  thinner: ["antiplatelet", "anticoagulant"],
  anticoagulant: ["antiplatelet", "anticoagulant"],
  antiplatelet: ["antiplatelet"],
  statin: ["statin"],
  steroid: ["steroid"],
  antibiotic: [
    "penicillin",
    "cephalosporin",
    "macrolide",
    "fluoroquinolone",
    "tetracycline",
    "antibacterial",
  ],
  antihypertensive: ["ccb", "arb", "beta_blocker", "diuretic", "antihypertensive"],
  opioid: ["opioid"],
};
/** Not in the formulary, but a doctor will ask about them by class. */
const EXTRA_CLASS_MEMBERS: Record<string, readonly string[]> = {
  anticoagulant: [
    "apixaban",
    "rivaroxaban",
    "dabigatran",
    "warfarin",
    "acenocoumarol",
    "heparin",
    "enoxaparin",
  ],
  nsaid: ["naproxen", "etoricoxib", "celecoxib"],
  ppi: ["esomeprazole"],
};

const STOPWORDS = new Set(
  (
    "a an the of for on in at to is are was were be been being has have had do does did any ever she her he his " +
    "him patient patients history hx what which who when where why how about with without from by as or and not " +
    "no yes there this that these those it its me my we our you your please tell show give list know also than " +
    "then so if all some kya hai tha thi the ka ki ke ko mein me se aur koi kuch unko usko unka uska iska inka " +
    "hua hui kabhi pehle enna irukka irundha unda kya? क्या है था थी का की के को में से और कोई कभी एनी " +
    "என்ன உண்டா இருக்கா இருந்ததா ஏதாவது"
  ).split(/\s+/),
);

const isLatin = (w: string) => /^[a-z0-9-]+$/.test(w);

/** A light English stemmer: plural, -ing, -ed, a doubled final consonant. Other scripts as they are. */
export function stem(word: string): string {
  if (!/^[a-z]+$/.test(word)) return word;
  let w = word;
  if (w.length > 5 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed") && !w.endsWith("eed")) w = w.slice(0, -2);
  else if (/(?:ss|us|is)$/.test(w)) return w;
  else if (w.length > 3 && /(?:s|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s")) return w.slice(0, -1);
  return /([bdgmnprt])\1$/.test(w) ? w.slice(0, -1) : w;
}

/** An Indic word without its final vowel signs or virama, so inflected forms share a prefix. */
const indicStem = (w: string) => w.replace(/\p{M}+$/u, "");
const letters = (w: string) => (w.match(/\p{L}/gu) ?? []).length;

/**
 * Lab and vital names where "blood" is the sample, not bleeding: "Blood urea" is a urea test, so a bleed
 * question never finds it (the bleeding cluster has "blood"). "Blood in the stool" keeps its "blood".
 */
const BLOOD_SAMPLE =
  /\bblood[\s-]+(urea|sugars?|glucose|pressure|counts?|tests?|groups?|reports?|cultures?|levels?|picture|work|investigations?)\b/g;

/** Words of a text, stemmed; stopwords out. */
export function words(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/x-rays?/g, "xray")
    .replace(BLOOD_SAMPLE, "$1")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
    .map((w) => (isLatin(w) ? stem(w) : w));
}

/** True when a chunk's word matches a query term: the same stem, or for Indic words a shared prefix. */
function matches(term: string, word: string): boolean {
  if (term === word) return true;
  if (isLatin(term) || isLatin(word)) return false;
  const [a, b] = term.length <= word.length ? [term, word] : [word, term];
  const s = indicStem(a);
  return letters(s) >= 3 && b.startsWith(s);
}

type Cluster = { id: string; terms: string[] };
const CLUSTERS: Cluster[] = Object.entries(CONCEPTS).map(([id, list]) => ({
  id,
  terms: [...new Set(list.flatMap((x) => words(x)))],
}));

function classMembers(word: string): string[] {
  const classes = CLASS_WORDS[word];
  if (!classes) return [];
  const names = FORMULARY.filter((e) => classes.includes(e.drugClass)).map((e) => e.generic);
  for (const c of classes) names.push(...(EXTRA_CLASS_MEMBERS[c] ?? []));
  return [...new Set(names.flatMap((n) => words(n)))];
}

export type QueryTerm = { term: string; weight: number; concept: string };

/** The question's terms: its own words (weight 1), their synonyms, generics of brands, members of classes. */
/**
 * Drug-class phrases read as one word before splitting, so "blood thinner" asks about anticoagulants and
 * never about bleeding ("blood" alone is in the bleeding cluster, and would match "Blood urea").
 */
const CLASS_PHRASES: readonly [RegExp, string][] = [
  [/\bblood[\s-]*thinn\w*/giu, " thinner "],
  [/\bkhoo?n\s+patl\w*/giu, " thinner "],
  [/खून\s*(को\s*)?पतल\S*/gu, " thinner "],
];

export function queryTerms(question: string): QueryTerm[] {
  for (const [re, word] of CLASS_PHRASES) question = question.replace(re, word);
  const out: QueryTerm[] = [];
  const add = (term: string, weight: number, concept: string) => {
    const same = out.find((t) => t.term === term && t.concept === concept);
    if (same) same.weight = Math.max(same.weight, weight);
    else out.push({ term, weight, concept });
  };
  for (const w of words(question)) {
    const clusters = CLUSTERS.filter((c) => c.terms.some((t) => matches(t, w)));
    const concept = clusters[0]?.id ?? `w:${w}`;
    add(w, 1, concept);
    for (const c of clusters) for (const t of c.terms) add(t, SYNONYM_WEIGHT, concept);
    for (const m of classMembers(w)) add(m, SYNONYM_WEIGHT, concept);
  }
  // A brand names its generic: "Voveran" → diclofenac.
  for (const h of findDrugs(question))
    if (h.score === 1 && h.isBrand) for (const g of words(h.entry.generic)) add(g, 1, `drug:${h.entry.id}`);
  return out;
}

export type Retrieved = { chunk: Chunk; score: number };

/** The `k` chunks that best answer the question, best first; none when nothing matches. */
export function retrieve(question: string, chunks: readonly Chunk[], k = 6): Retrieved[] {
  const terms = queryTerms(question);
  if (!terms.length || !chunks.length) return [];
  const docs = chunks.map((c) => words(c.text));
  const avg = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const t of terms) df.set(t.term, docs.filter((d) => d.some((w) => matches(t.term, w))).length);
  const concepts = [...new Set(terms.map((t) => t.concept))];
  const scored = chunks.map((chunk, i) => {
    const doc = docs[i]!;
    const best = new Map<string, number>();
    for (const t of terms) {
      const tf = doc.filter((w) => matches(t.term, w)).length;
      if (!tf) continue;
      const n = df.get(t.term) ?? 0;
      const idf = Math.log(1 + (chunks.length - n + 0.5) / (n + 0.5));
      const s = t.weight * idf * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * doc.length) / avg)));
      best.set(t.concept, Math.max(best.get(t.concept) ?? 0, s));
    }
    const sum = [...best.values()].reduce((a, b) => a + b, 0);
    const coord = (1 + best.size) / (1 + concepts.length);
    const confirmed = chunk.sourceKey === "doctor_confirmed" ? 1.15 : 1;
    return { chunk, score: sum * coord * confirmed };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || (b.chunk.date ?? "").localeCompare(a.chunk.date ?? ""))
    .slice(0, k);
}
