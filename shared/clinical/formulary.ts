import type { RxForm } from "../schemas/note.ts";

export type FormularyEntry = {
  id: string;
  generic: string;
  brands: string[];
  aliases: string[];
  drugClass: string;
  forms: RxForm[];
  strengths: number[];
  defaultUnit: string;
};

function entry(
  generic: string,
  brands: string[],
  drugClass: string,
  forms: RxForm[],
  strengths: number[],
  defaultUnit = "mg",
  aliases: string[] = [],
): FormularyEntry {
  const id = generic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return { id, generic, brands, aliases, drugClass, forms, strengths, defaultUnit };
}

export const FORMULARY: FormularyEntry[] = [
  entry(
    "Paracetamol",
    ["Dolo", "Crocin", "Calpol"],
    "analgesic",
    ["tablet", "syrup"],
    [500, 650, 125, 250],
    "mg",
    ["pcm", "acetaminophen"],
  ),
  entry("Ibuprofen + Paracetamol", ["Combiflam"], "nsaid", ["tablet"], [400], "mg"),
  entry("Ibuprofen", ["Brufen"], "nsaid", ["tablet", "syrup"], [200, 400], "mg"),
  entry("Diclofenac", ["Voveran"], "nsaid", ["tablet", "injection", "gel"], [50, 75, 100], "mg"),
  entry("Aceclofenac", ["Zerodol"], "nsaid", ["tablet"], [100], "mg"),
  entry("Pantoprazole", ["Pan", "Pantocid", "Pantop"], "ppi", ["tablet", "injection"], [20, 40], "mg"),
  entry("Omeprazole", ["Omez"], "ppi", ["capsule"], [20, 40], "mg"),
  entry("Rabeprazole", ["Rablet", "Razo"], "ppi", ["tablet"], [10, 20], "mg"),
  entry("Domperidone", ["Domstal"], "antiemetic", ["tablet", "syrup"], [10], "mg"),
  entry("Ondansetron", ["Ondem", "Emeset"], "antiemetic", ["tablet", "injection", "syrup"], [4, 8], "mg"),
  entry("Dicyclomine", ["Cyclopam"], "antispasmodic", ["tablet", "injection"], [10, 20], "mg"),
  entry("Cetirizine", ["Okacet", "Cetzine", "Alerid"], "antihistamine", ["tablet", "syrup"], [5, 10], "mg"),
  entry("Levocetirizine", ["Levocet", "Xyzal", "Teczine"], "antihistamine", ["tablet", "syrup"], [5], "mg"),
  entry("Fexofenadine", ["Allegra"], "antihistamine", ["tablet"], [120, 180], "mg"),
  entry(
    "Montelukast + Levocetirizine",
    ["Montair LC", "Montek LC", "Montair-LC", "Montek-LC"],
    "antihistamine",
    ["tablet"],
    [10],
    "mg",
    ["montelukast levocetirizine"],
  ),
  entry("Chlorpheniramine", ["Piriton"], "antihistamine", ["tablet"], [4], "mg", ["cpm"]),
  entry("Amoxicillin", ["Mox", "Novamox"], "penicillin", ["capsule", "syrup"], [250, 500], "mg", [
    "amoxycillin",
  ]),
  entry(
    "Amoxicillin + Clavulanate",
    ["Augmentin", "Moxclav", "Clavam"],
    "penicillin",
    ["tablet", "syrup"],
    [375, 625, 1000],
    "mg",
    ["amoxiclav", "co-amoxiclav"],
  ),
  entry("Ampicillin", ["Ampilin"], "penicillin", ["capsule", "injection"], [250, 500], "mg"),
  entry(
    "Azithromycin",
    ["Azee", "Azithral", "Zithromax"],
    "macrolide",
    ["tablet", "syrup"],
    [250, 500],
    "mg",
  ),
  entry("Clarithromycin", ["Claribid"], "macrolide", ["tablet"], [250, 500], "mg"),
  entry("Cefixime", ["Taxim-O", "Zifi", "Taxim O"], "cephalosporin", ["tablet", "syrup"], [100, 200], "mg"),
  entry("Cefpodoxime", ["Cepodem"], "cephalosporin", ["tablet"], [100, 200], "mg"),
  entry("Ceftriaxone", ["Monocef"], "cephalosporin", ["injection"], [250, 500, 1000], "mg"),
  entry("Ciprofloxacin", ["Ciplox", "Cifran"], "fluoroquinolone", ["tablet", "drops"], [250, 500], "mg"),
  entry("Ofloxacin + Ornidazole", ["O2", "Oflox-OZ", "Oflox OZ"], "fluoroquinolone", ["tablet"], [200], "mg"),
  entry("Levofloxacin", ["Levoflox", "Glevo"], "fluoroquinolone", ["tablet"], [250, 500, 750], "mg"),
  entry(
    "Metronidazole",
    ["Metrogyl", "Flagyl"],
    "nitroimidazole",
    ["tablet", "syrup", "injection"],
    [200, 400],
    "mg",
  ),
  entry("Doxycycline", ["Doxt", "Doxy-1", "Doxy 1"], "tetracycline", ["capsule"], [100], "mg"),
  entry("Nitrofurantoin", ["Niftran"], "antibacterial", ["capsule"], [100], "mg"),
  // Without it, "Cotrimoxazole" fuzzy-matched Clotrimazole (an antifungal cream).
  entry(
    "Cotrimoxazole",
    ["Septran", "Septran DS", "Bactrim", "Bactrim DS"],
    "sulfonamide",
    ["tablet", "syrup"],
    [480, 960],
    "mg",
    ["co-trimoxazole", "cotrimoxazol"],
  ),
  entry("Albendazole", ["Zentel"], "anthelmintic", ["tablet", "syrup"], [400], "mg"),
  entry("Ivermectin", ["Ivecop"], "anthelmintic", ["tablet"], [6, 12], "mg"),
  entry("Metformin", ["Glycomet", "Glyciphage"], "biguanide", ["tablet"], [500, 850, 1000], "mg"),
  entry("Glimepiride", ["Amaryl", "Glimy"], "sulfonylurea", ["tablet"], [1, 2, 4], "mg"),
  entry("Glipizide", ["Glynase"], "sulfonylurea", ["tablet"], [5, 10], "mg"),
  entry("Amlodipine", ["Amlong", "Stamlo", "Amlopres"], "ccb", ["tablet"], [2.5, 5, 10], "mg"),
  entry("Amiloride", ["Biduret"], "diuretic", ["tablet"], [5], "mg"),
  entry("Telmisartan", ["Telma", "Telmikind"], "arb", ["tablet"], [20, 40, 80], "mg"),
  entry("Losartan", ["Losar", "Repace"], "arb", ["tablet"], [25, 50], "mg"),
  entry("Metoprolol", ["Met XL", "Metolar"], "beta_blocker", ["tablet"], [25, 50], "mg"),
  entry("Atenolol", ["Aten", "Tenormin"], "beta_blocker", ["tablet"], [25, 50], "mg"),
  entry("Furosemide", ["Lasix"], "diuretic", ["tablet", "injection"], [20, 40], "mg", ["frusemide"]),
  entry("Atorvastatin", ["Atorva", "Lipvas"], "statin", ["tablet"], [10, 20, 40], "mg"),
  entry("Aspirin", ["Ecosprin"], "antiplatelet", ["tablet"], [75, 150], "mg"),
  entry("Clopidogrel", ["Clopilet", "Plavix"], "antiplatelet", ["tablet"], [75], "mg"),
  entry("Levothyroxine", ["Thyronorm", "Eltroxin"], "thyroid", ["tablet"], [25, 50, 75, 100], "mcg", [
    "thyroxine",
  ]),
  entry("Salbutamol", ["Asthalin"], "bronchodilator", ["inhaler", "tablet", "syrup"], [100, 2, 4], "mcg"),
  entry("Levosalbutamol", ["Levolin"], "bronchodilator", ["inhaler"], [50], "mcg"),
  entry("Budesonide", ["Budecort"], "steroid", ["inhaler"], [100, 200], "mcg"),
  entry("Prednisolone", ["Wysolone", "Omnacortil"], "steroid", ["tablet"], [5, 10, 20, 40], "mg"),
  entry("Prednisone", [], "steroid", ["tablet"], [5, 10, 20], "mg"),
  entry("Dexamethasone", ["Decdan", "Dexona"], "steroid", ["tablet", "injection"], [0.5, 4, 8], "mg"),
  entry("Hydrocortisone", ["Efcorlin"], "steroid", ["injection", "cream"], [100], "mg"),
  entry("Ambroxol combination", ["Ascoril", "Mucolite", "Ascoril LS"], "expectorant", ["syrup"], [], "ml"),
  entry(
    "Dextromethorphan combination",
    ["Benadryl DR", "Grilinctus", "Benadryl"],
    "antitussive",
    ["syrup"],
    [],
    "ml",
  ),
  entry("Oral rehydration salts", ["Electral"], "rehydration", ["sachet"], [], "g", ["ors"]),
  entry("Calcium + Vitamin D3", ["Shelcal", "Calcimax"], "supplement", ["tablet"], [500], "mg"),
  entry("Vitamin B complex", ["Becosules"], "supplement", ["capsule"], [], "mg"),
  entry(
    "Ferrous sulphate + Folic acid",
    ["Livogen", "Autrin"],
    "supplement",
    ["tablet", "capsule"],
    [],
    "mg",
    ["iron folic acid"],
  ),
  entry("Folic acid", ["Folvite"], "supplement", ["tablet"], [5], "mg"),
  entry("Povidone iodine gargle", ["Betadine", "Betadine gargle"], "antiseptic", ["gargle"], [2], "%"),
  entry("Chlorhexidine mouthwash", ["Hexidine"], "antiseptic", ["gargle"], [0.2], "%"),
  entry("Clotrimazole", ["Candid"], "antifungal", ["cream", "drops"], [1], "%"),
  entry("Fluconazole", ["Forcan", "Zocon"], "antifungal", ["tablet"], [150], "mg"),
  entry("Clonazepam", ["Rivotril", "Clonotril"], "benzodiazepine", ["tablet"], [0.25, 0.5, 1, 2], "mg"),
  entry("Lorazepam", ["Ativan"], "benzodiazepine", ["tablet"], [1, 2], "mg"),
  entry("Clonidine", ["Arkamin"], "antihypertensive", ["tablet"], [0.1], "mg"),
  entry("Hydroxyzine", ["Atarax"], "antihistamine", ["tablet"], [10, 25], "mg"),
  entry("Hydralazine", ["Nepresol"], "antihypertensive", ["tablet"], [25], "mg"),
  entry("Tramadol", ["Contramal", "Ultracet"], "opioid", ["tablet", "injection"], [50, 100], "mg"),
  entry("Trazodone", ["Trazonil"], "antidepressant", ["tablet"], [25, 50], "mg"),
  entry("Ranitidine", ["Rantac", "Zinetac"], "h2_blocker", ["tablet"], [150], "mg"),
  entry("Sucralfate", ["Sucrafil"], "gi_protectant", ["syrup"], [], "ml"),
  entry("Lactulose", ["Duphalac"], "laxative", ["syrup"], [], "ml"),
  entry("Insulin regular", ["Actrapid", "Huminsulin R"], "insulin", ["injection"], [], "units"),
  entry("Tetanus toxoid", ["TT"], "vaccine", ["injection"], [0.5], "ml", ["tt injection"]),
  entry("Pheniramine", ["Avil"], "antihistamine", ["injection", "tablet"], [22.75, 25], "mg"),
  entry("Mupirocin", ["T-Bact"], "antibiotic_topical", ["ointment"], [2], "%"),
];

export const FORMULARY_BY_ID = new Map(FORMULARY.map((e) => [e.id, e]));

export const LASA_PAIRS: [string, string][] = [
  ["Clonazepam", "Clonidine"],
  ["Hydroxyzine", "Hydralazine"],
  ["Metformin", "Metronidazole"],
  ["Prednisolone", "Prednisone"],
  ["Glimepiride", "Glipizide"],
  ["Amlodipine", "Amiloride"],
  ["Tramadol", "Trazodone"],
  ["Losartan", "Lorazepam"],
  ["Cotrimoxazole", "Clotrimazole"],
];

export const TEST_CATALOG: {
  name: string;
  category: "lab" | "imaging" | "cardiac" | "other";
  patterns: RegExp;
}[] = [
  {
    name: "Complete blood count (CBC)",
    category: "lab",
    patterns: /\b(cbc|complete blood (count|picture)|hemogram|haemogram)\b/i,
  },
  { name: "C-reactive protein (CRP)", category: "lab", patterns: /\bcrp\b|c reactive protein/i },
  { name: "ESR", category: "lab", patterns: /\besr\b/i },
  { name: "Liver function test (LFT)", category: "lab", patterns: /\b(lft|liver function)/i },
  {
    name: "Kidney function test (KFT)",
    category: "lab",
    patterns: /\b(kft|rft|renal function|kidney function)/i,
  },
  { name: "HbA1c", category: "lab", patterns: /\bhba1c\b|glycated/i },
  { name: "Fasting blood sugar (FBS)", category: "lab", patterns: /\bfbs\b|fasting (blood )?sugar/i },
  { name: "Post-prandial blood sugar (PPBS)", category: "lab", patterns: /\bppbs\b|post ?prandial/i },
  { name: "Random blood sugar (RBS)", category: "lab", patterns: /\b(rbs|grbs)\b|random (blood )?sugar/i },
  { name: "Lipid profile", category: "lab", patterns: /lipid profile/i },
  { name: "Thyroid profile (TSH)", category: "lab", patterns: /\btsh\b|thyroid (profile|function)/i },
  {
    name: "Urine routine and microscopy",
    category: "lab",
    patterns: /urine (routine|r ?\/ ?m|test|examination)/i,
  },
  { name: "Urine culture", category: "lab", patterns: /urine culture/i },
  { name: "Throat swab culture", category: "lab", patterns: /throat swab/i },
  { name: "Blood culture", category: "lab", patterns: /blood culture/i },
  { name: "Widal test", category: "lab", patterns: /\bwidal\b/i },
  { name: "Dengue NS1 antigen", category: "lab", patterns: /dengue|ns1/i },
  { name: "Malaria antigen / smear", category: "lab", patterns: /malaria|\bmp\b smear/i },
  { name: "Serum electrolytes", category: "lab", patterns: /electrolytes/i },
  { name: "Chest X-ray PA view", category: "imaging", patterns: /(chest x ?-?ray|cxr)( pa( view)?)?/i },
  { name: "X-ray", category: "imaging", patterns: /\bx ?-?ray\b/i },
  { name: "Ultrasound abdomen", category: "imaging", patterns: /\b(usg|ultrasound|sonography)\b/i },
  { name: "CT scan", category: "imaging", patterns: /\bct( scan)?\b/i },
  { name: "MRI", category: "imaging", patterns: /\bmri\b/i },
  { name: "ECG", category: "cardiac", patterns: /\b(ecg|ekg)\b/i },
  { name: "2D Echo", category: "cardiac", patterns: /\becho\b|echocardiogra/i },
];

export function flowDictionary(): string {
  const names = new Set<string>();
  for (const e of FORMULARY) {
    names.add(e.generic);
    for (const b of e.brands) names.add(b);
  }
  for (const t of TEST_CATALOG) names.add(t.name.replace(/\s*\(.*\)$/, ""));
  for (const extra of [
    "Dictora",
    "Dictora",
    "HbA1c",
    "SpO2",
    "1-0-1",
    "BD",
    "TDS",
    "OD",
    "HS",
    "SOS",
    "STAT",
  ])
    names.add(extra);
  return [...names].sort((a, b) => a.localeCompare(b)).join("\n") + "\n";
}
