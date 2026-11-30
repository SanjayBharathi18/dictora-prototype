import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeNumbers } from "./numbers.ts";
import { parseQuickAdd } from "./quick-add.ts";
import { parseFindings } from "./findings.ts";
import { parseDiagnosis } from "./diagnosis.ts";
import { parseRxLine } from "./rx-line.ts";
import { parsePlan } from "./plan-router.ts";
import { parseCommand, parseYesNo } from "./commands.ts";
import { rulesQa } from "./qa-rules.ts";
import { splitFindingsAndDiagnosis } from "./diagnose-split.ts";

test("number words", () => {
  assert.equal(normalizeNumbers("BP one forty by ninety"), "BP 140 by 90");
  assert.equal(normalizeNumbers("temp hundred and one point four"), "temp 101.4");
  assert.equal(
    normalizeNumbers("phone nine eight four five zero one two three four five"),
    "phone 9845012345",
  );
  assert.equal(normalizeNumbers("one zero one five days"), "1-0-1 5 days");
  assert.equal(normalizeNumbers("pulse eighty eight"), "pulse 88");
  assert.equal(normalizeNumbers("saat din"), "7 din");
});

test("quick add: full sentence", () => {
  assert.deepEqual(parseQuickAdd("Token 14, Ramesh Kumar, 45, male, phone 98450 12345"), {
    tokenNo: 14,
    name: "Ramesh Kumar",
    ageYears: 45,
    sex: "M",
    phone: "9845012345",
    abha: null,
    language: null,
  });
});

test("quick add: short form with language", () => {
  const r = parseQuickAdd("token number 7 Lakshmi 62 female Tamil");
  assert.equal(r.tokenNo, 7);
  assert.equal(r.name, "Lakshmi");
  assert.equal(r.ageYears, 62);
  assert.equal(r.sex, "F");
  assert.equal(r.language, "ta-IN");
});

test("findings: vitals and exam", () => {
  const f = parseFindings("BP 140 by 90, pulse 88, temp 100.2, SpO2 97, throat congested, chest clear");
  assert.equal(f.vitals.bpSystolic, 140);
  assert.equal(f.vitals.bpDiastolic, 90);
  assert.equal(f.vitals.pulse, 88);
  assert.equal(f.vitals.tempValue, 100.2);
  assert.equal(f.vitals.tempUnit, "F");
  assert.equal(f.vitals.spo2, 97);
  assert.deepEqual(
    f.exam.map((e) => [e.system, e.finding]),
    [
      ["Throat", "Throat congested"],
      ["Chest", "Clear"],
    ],
  );
});

test("findings: spoken BP", () => {
  const f = parseFindings("BP one forty over ninety");
  assert.equal(f.vitals.bpSystolic, 140);
  assert.equal(f.vitals.bpDiastolic, 90);
});

test("diagnosis with rule out", () => {
  const d = parseDiagnosis("Acute pharyngitis. Rule out streptococcal infection");
  assert.deepEqual(
    d.items.map((i) => [i.text, i.kind]),
    [
      ["Acute pharyngitis", "provisional"],
      ["Streptococcal infection", "rule_out"],
    ],
  );
});

test("rx: complete paracetamol line", () => {
  const r = parseRxLine("Paracetamol 650 one tablet twice daily after food for 5 days")!;
  assert.equal(r.generic, "Paracetamol");
  assert.equal(r.strength, "650 mg");
  assert.equal(r.dose, "1 tablet");
  assert.equal(r.frequency, "BD");
  assert.equal(r.pattern, "1-0-1");
  assert.equal(r.timing, "after_food");
  assert.equal(r.durationValue, 5);
  assert.equal(r.durationUnit, "days");
});

test("rx: cetirizine at night has no dose or duration", () => {
  const r = parseRxLine("Cetirizine 10 at night")!;
  assert.equal(r.strength, "10 mg");
  assert.equal(r.dose, null);
  assert.equal(r.frequency, "HS");
  assert.equal(r.pattern, "0-0-1");
  assert.equal(r.durationValue, null);
});

test("rx: brand Pan with empty stomach", () => {
  const r = parseRxLine("Tab Pan 40 empty stomach once daily for one week")!;
  assert.equal(r.generic, "Pantoprazole");
  assert.equal(r.brand, "Pan");
  assert.equal(r.strength, "40 mg");
  assert.equal(r.frequency, "OD");
  assert.equal(r.timing, "empty_stomach");
  assert.equal(r.durationValue, 1);
  assert.equal(r.durationUnit, "weeks");
});

test("rx: 1-0-1 spoken as digits", () => {
  const r = parseRxLine("Amoxicillin 500 one zero one five days")!;
  assert.equal(r.strength, "500 mg");
  assert.equal(r.pattern, "1-0-1");
  assert.equal(r.frequency, "BD");
  assert.equal(r.durationValue, 5);
});

test("rx: syrup dose in ml", () => {
  const r = parseRxLine("Syrup Ascoril 5 ml three times a day for 5 days")!;
  assert.equal(r.form, "syrup");
  assert.equal(r.brand, "Ascoril");
  assert.equal(r.dose, "5 ml");
  assert.equal(r.frequency, "TDS");
  assert.equal(r.durationValue, 5);
});

test("rx: SOS for fever", () => {
  const r = parseRxLine("Tab Dolo 650 SOS for fever")!;
  assert.equal(r.generic, "Paracetamol");
  assert.equal(r.strength, "650 mg");
  assert.equal(r.frequency, "SOS");
  assert.equal(r.instructions, "for fever");
});

test("rx: Hindi khali pet", () => {
  const r = parseRxLine("Pantop 40 khali pet ek baar saat din")!;
  assert.equal(r.generic, "Pantoprazole");
  assert.equal(r.frequency, "OD");
  assert.equal(r.timing, "empty_stomach");
  assert.equal(r.durationValue, 7);
});

test("rx: inhaler puffs", () => {
  const r = parseRxLine("Inhaler Asthalin 2 puffs SOS")!;
  assert.equal(r.generic, "Salbutamol");
  assert.equal(r.dose, "2 puffs");
  assert.equal(r.frequency, "SOS");
});

test("plan router: demo dictation", () => {
  const p = parsePlan(
    "Paracetamol 650 one tablet twice daily after food for 5 days. Cetirizine 10 at night. Get CBC and throat swab. Give injection diclofenac 75 IM stat. Warm saline gargles, plenty of fluids. Review after 5 days, earlier if fever persists.",
  );
  assert.deepEqual(
    p.rx.map((r) => r.generic),
    ["Paracetamol", "Cetirizine"],
  );
  assert.deepEqual(
    p.investigations.map((i) => i.name),
    ["Complete blood count (CBC)", "Throat swab culture"],
  );
  assert.equal(p.nursing.length, 1);
  assert.equal(p.nursing[0]!.details, "Inj. Diclofenac 75 mg IM stat");
  assert.deepEqual(
    p.advice.map((a) => a.text),
    ["Warm saline gargles", "Plenty of fluids"],
  );
  assert.equal(p.followUp?.afterValue, 5);
  assert.equal(p.followUp?.condition, "Earlier if fever persists");
});

test("plan router: investigations list", () => {
  const p = parsePlan("Get CBC, CRP and chest X-ray PA view");
  assert.deepEqual(
    p.investigations.map((i) => [i.name, i.category]),
    [
      ["Complete blood count (CBC)", "lab"],
      ["C-reactive protein (CRP)", "lab"],
      ["Chest X-ray PA view", "imaging"],
    ],
  );
});

test("plan router: two nursing orders", () => {
  const p = parsePlan("Nebulise with salbutamol now and recheck SpO2 after 20 minutes");
  assert.equal(p.nursing.length, 2);
  assert.equal(p.nursing[0]!.type, "nebulization");
  assert.equal(p.nursing[1]!.type, "vitals_check");
});

test("plan router: two drugs in one sentence", () => {
  const p = parsePlan("Paracetamol 650 twice daily for 3 days and cetirizine 10 at night for 3 days");
  assert.equal(p.rx.length, 2);
});

test("commands", () => {
  assert.deepEqual(parseCommand("Dictora next", "conversation"), { intent: "next" });
  assert.equal(parseCommand("aage kya hua?", "conversation"), null);
  assert.deepEqual(parseCommand("delete last", "dictation"), { intent: "delete_last" });
  assert.deepEqual(parseCommand("Dictora, confirm.", "dictation"), { intent: "confirm" });
  assert.deepEqual(parseCommand("haan sahi hai", "answer"), { intent: "yes" });
  assert.deepEqual(parseCommand("delete medicine 2", "dictation"), { intent: "delete_row", row: 2 });
  assert.equal(parseCommand("Paracetamol 650 one tablet twice daily", "dictation"), null);
  assert.equal(parseYesNo("हाँ जी, ठीक है।"), "yes");
  assert.equal(parseYesNo("illa"), "no");
});

test("rules Q&A pairs doctor questions with patient answers", () => {
  const qa = rulesQa(
    "doctor (hi-IN): bukhar kab se hai?\npatient (hi-IN): chaar din se\nunknown: khansi bhi hai?\nunknown: haan sukhi khansi\npatient: penicillin se allergy hai",
  );
  assert.equal(qa.items.length, 2);
  assert.equal(qa.items[0]!.question, "bukhar kab se hai?");
  assert.equal(qa.items[0]!.answer, "chaar din se");
  assert.deepEqual(qa.mentioned.allergies, ["penicillin"]);
});

test("rules Q&A builds conversation turns and uses English lines", () => {
  const qa = rulesQa(
    "unknown (ta-IN): காய்ச்சல் எத்தனை நாளா இருக்கு?\n[English: How many days have you had fever?]\nunknown (ta-IN): மூணு நாளா\n[English: For three days]",
  );
  assert.equal(qa.turns.length, 2);
  assert.equal(qa.turns[0]!.speaker, "doctor");
  assert.equal(qa.turns[0]!.english, "How many days have you had fever?");
  assert.equal(qa.turns[1]!.speaker, "patient");
  assert.equal(qa.turns[1]!.original, "மூணு நாளா");
  assert.equal(qa.items[0]!.answer, "For three days");
});

test("diagnosis tab split: findings vs diagnosis", () => {
  const s = splitFindingsAndDiagnosis(
    "BP 140 by 90, pulse 88, temp 100.2. Throat congested, tonsils enlarged, chest clear. Acute pharyngitis. Rule out strep throat.",
  );
  assert.match(s.findings, /BP 140/);
  assert.match(s.findings, /Throat congested/);
  assert.equal(s.diagnosis, "Acute pharyngitis. Rule out strep throat.");
  assert.deepEqual(splitFindingsAndDiagnosis("Viral fever."), { findings: "", diagnosis: "Viral fever." });
});

test("commands: tab names", () => {
  assert.deepEqual(parseCommand("Dictora prescription", "dictation"), { intent: "go", stage: "review" });
  assert.deepEqual(parseCommand("Dictora examination", "dictation"), { intent: "go", stage: "diagnose" });
});
