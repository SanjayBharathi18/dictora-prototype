import { test } from "node:test";
import assert from "node:assert/strict";
import { allergyHit, cleanMentioned } from "./allergy.ts";

const rec = (recorded: string[], mentioned: string[] = []) => ({ recorded, mentioned });
const drug = (drugSpoken: string, generic: string | null = null, drugClass: string | null = null) => ({
  drugSpoken,
  generic,
  drugClass,
});

test("BUG-068: penicillins outside the hospital list are caught", () => {
  for (const name of ["Cloxacillin", "Penicillin V", "Flucloxacillin", "Dicloxacillin"]) {
    const hit = allergyHit(drug(name), rec(["Penicillin"]));
    assert.ok(hit, name);
    assert.equal(hit.mentionedToday, false);
  }
  assert.equal(allergyHit(drug("Cloxacillin"), rec(["Penicillin"]))?.className, "penicillin");
  assert.equal(allergyHit(drug("Penicillin V"), rec(["Penicillin"]))?.reason, "name");
});

test("formulary drugs still match by class", () => {
  assert.equal(
    allergyHit(drug("Amoxicillin", "Amoxicillin", "penicillin"), rec(["penicillin"]))?.reason,
    "class",
  );
  assert.equal(allergyHit(drug("Amoxil", "Amoxicillin", "penicillin"), rec(["amoxicillin"]))?.reason, "name");
  assert.equal(
    allergyHit(drug("Augmentin", "Amoxicillin + Clavulanate", "penicillin"), rec(["PCN"]))?.className,
    "penicillin",
  );
  assert.ok(allergyHit(drug("Cefixime", "Cefixime", "cephalosporin"), rec(["cephalosporins"])));
  assert.ok(allergyHit(drug("Azithral", "Azithromycin", "macrolide"), rec(["macrolide"])));
  assert.ok(allergyHit(drug("Voveran", "Diclofenac", "nsaid"), rec(["painkiller"])));
});

test("no false alarms", () => {
  assert.equal(allergyHit(drug("Dolo", "Paracetamol", "analgesic"), rec(["painkiller"])), null);
  assert.equal(allergyHit(drug("Telma", "Telmisartan", "arb"), rec(["carbamazepine"])), null);
  assert.equal(allergyHit(drug("Cetirizine", "Cetirizine", "antihistamine"), rec(["penicillin"])), null);
  assert.equal(allergyHit(drug("Pan", "Pantoprazole", "ppi"), rec(["sulfa"])), null);
});

test("BUG-069: an allergy mentioned today raises the flag, labelled as such", () => {
  const hit = allergyHit(drug("Septran"), rec([], ["sulfa"]));
  assert.ok(hit);
  assert.equal(hit.mentionedToday, true);
  assert.equal(hit.className, "sulfonamide");
  assert.equal(allergyHit(drug("Septran"), rec([], ["koi nahi", "none", "no"])), null);
});

test("mentioned allergies drop negations and fragments", () => {
  assert.deepEqual(cleanMentioned(["sulfa", "None", "koi nahi", "NKDA", "ab", " dust "]), ["sulfa", "dust"]);
});
