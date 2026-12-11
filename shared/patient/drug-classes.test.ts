import { test } from "node:test";
import assert from "node:assert/strict";
import { classesIn, classOf, medicineTerms, namesIn, rxMatches } from "./drug-classes.ts";

test("CH-12.T3 classes people say instead of names, in 7 languages, in their script and typed", () => {
  const cases: [string, string][] = [
    ["When do I take the blood thinner?", "blood_thinner"],
    ["இரத்தம் உறைதல் மாத்திரை எப்போது?", "blood_thinner"],
    ["ratham uraithal mathirai eppo?", "blood_thinner"],
    ["खून पतला करने की दवा कब लेनी है?", "blood_thinner"],
    ["khoon patla karne ki goli", "blood_thinner"],
    ["రక్తం పలుచబడే మాత్ర ఎప్పుడు?", "blood_thinner"],
    ["ರಕ್ತ ತೆಳುವಾಗಿಸುವ ಮಾತ್ರೆ", "blood_thinner"],
    ["রক্ত পাতলা করার ওষুধ", "blood_thinner"],
    ["रक्त पातळ करणारी गोळी", "blood_thinner"],
    ["Can I take my old pain tablet?", "pain"],
    ["पुरानी दर्द की गोली", "pain"],
    ["dard ki goli", "pain"],
    ["பழைய வலி மாத்திரை", "pain"],
    ["vali mathirai", "pain"],
    ["నొప్పి మాత్ర", "pain"],
    ["ನೋವಿನ ಮಾತ್ರೆ", "pain"],
    ["ব্যথার ওষুধ", "pain"],
    ["दुखण्याची गोळी", "pain"],
    ["BP ki goli kab leni hai?", "bp"],
    ["பிபி மாத்திரை", "bp"],
    ["బీపీ మాత్ర", "bp"],
    ["ಬಿಪಿ ಮಾತ್ರೆ", "bp"],
    ["প্রেসারের ওষুধ", "bp"],
    ["बीपीची गोळी", "bp"],
    ["when do I take my BP", "bp"],
    ["சர்க்கரை மாத்திரை எப்போது சாப்பிட வேண்டும்?", "sugar"],
    ["sugar mathirai", "sugar"],
    ["शुगर की गोली", "sugar"],
    ["షుగర్ మాత్ర", "sugar"],
    ["ಶುಗರ್ ಮಾತ್ರೆ", "sugar"],
    ["সুগারের ওষুধ", "sugar"],
    ["शुगरची गोळी", "sugar"],
    ["gas ki goli", "acidity"],
    ["when do I take calcium?", "calcium"],
    ["கால்சியம் மாத்திரை", "calcium"],
    ["antibiotic", "antibiotic"],
    ["thyroid tablet", "thyroid"],
  ];
  for (const [text, want] of cases)
    assert.ok(classesIn(text).includes(want as never), `${text} → ${classesIn(text)}`);
});

test("CH-12.T3 key words alone are not a class: 'BP check', 'knee pain'", () => {
  assert.deepEqual(classesIn("BP check every day?"), []);
  assert.deepEqual(classesIn("my knee pain is better"), []);
  assert.deepEqual(classesIn("When I take a walk, pain comes"), []);
  assert.deepEqual(classesIn(""), []);
});

test("CH-12.T3 names: typed, brands, and in Indian scripts", () => {
  assert.deepEqual(namesIn("apixaban kab leni hai"), ["apixaban"]);
  assert.deepEqual(namesIn("Eliquis"), ["apixaban"]);
  assert.deepEqual(namesIn("அபிக்சபான் எப்போது?"), ["apixaban"]);
  assert.deepEqual(namesIn("डोलो ले सकती हूँ?"), ["paracetamol"]);
  assert.deepEqual(namesIn("Dolo 650"), ["paracetamol"]);
  assert.deepEqual(namesIn("can I take diclofenac"), ["diclofenac"]);
  assert.deepEqual(namesIn("మెట్‌ఫార్మిన్"), ["metformin"]);
  assert.deepEqual(namesIn("Can I take my old pain tablet?"), [], "'pain' is not the brand Pan");
});

test("CH-12.T3 a prescription row matches by name or by class", () => {
  const apixaban = { generic: "Apixaban", drugSpoken: "apixaban 2.5", brand: null };
  const paracetamol = { generic: "Paracetamol", drugSpoken: "Dolo 650", brand: "Dolo" };
  const metformin = { generic: "Metformin", drugSpoken: "metformin 500", brand: null };
  const calcium = { generic: "Calcium + Vitamin D3", drugSpoken: "shelcal", brand: null };
  const blood = medicineTerms("இரத்தம் உறைதல் மாத்திரை எப்போது?");
  assert.ok(rxMatches(apixaban, blood));
  assert.ok(!rxMatches(metformin, blood));
  assert.ok(rxMatches(paracetamol, medicineTerms("pain tablet")));
  assert.ok(rxMatches(paracetamol, medicineTerms("paracetamol")));
  assert.ok(rxMatches(metformin, medicineTerms("சர்க்கரை மாத்திரை")));
  assert.ok(rxMatches(calcium, medicineTerms("கால்சியம் மாத்திரை")));
  assert.ok(!rxMatches(apixaban, medicineTerms("hello")));
  assert.ok(!rxMatches({ generic: null, drugSpoken: null }, blood));
});

test("CH-12.T3 the class of a medicine, from any of its names", () => {
  assert.equal(classOf("Apixaban 2.5"), "blood_thinner");
  assert.equal(classOf("Dolo 650"), "pain");
  assert.equal(classOf("Diclofenac"), "pain");
  assert.equal(classOf("Pantoprazole 40"), "acidity");
  assert.equal(classOf("Amlodipine"), "bp");
  assert.equal(classOf("Calcium + Vitamin D3"), "calcium");
  assert.equal(classOf("Hydroxyzine"), null);
});
