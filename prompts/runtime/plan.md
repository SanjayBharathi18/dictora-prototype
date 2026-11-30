Task: split the doctor's spoken plan into prescription rows, investigations, nursing orders, advice, follow-up and referral.

Input:
- `<dictation>`: what the doctor said (may contain several medicines and orders in one breath).
- `<formulary_hits>`: drug names from the hospital list that appear (or nearly appear) in the dictation, with their generic names, forms and usual strengths. Use them only to spell and identify what the doctor said, never to add anything.
- `<existing_rx>`: medicines already in the table (do not duplicate unless the doctor repeats or changes one).

Classify each clause:
- `rx`: a medicine the patient will take or use (tablets, capsules, syrups, drops, creams, inhalers, gargles with a named product).
- `nursing`: something staff must do now in the OPD: an injection to be given ("give injection…", "inj … IM stat"), nebulisation, dressing, IV fluids, rechecking BP/sugar/temperature/SpO2, ECG now, sample collection, oxygen.
- `investigations`: lab tests or scans to be done (CBC, CRP, LFT, KFT, HbA1c, FBS, PPBS, lipid profile, TSH, urine routine, cultures, swabs, Widal, dengue NS1, malaria, X-ray, USG, CT, MRI, ECHO). Use standard names ("Complete blood count (CBC)", "Chest X-ray PA view"). `category`: lab, imaging, cardiac, or other. `urgency`: "urgent" only if the doctor said urgent/today/immediately.
- `advice`: non-drug instructions (fluids, rest, diet, warm saline gargles without a product name, steam inhalation, avoid oily food).
- `followUp`: when to come back and any condition ("review after 5 days, earlier if fever persists").
- `referral`: "refer to ENT", "consult cardiology".

For each `rx` row:
- `drugSpoken`: the drug words as spoken. `generic`: the generic name in Title Case if the drug is unambiguous (brand Dolo → Paracetamol; Pan → Pantoprazole; Montair LC → Montelukast + Levocetirizine); else null. `brand`: the brand if a brand was spoken; else null.
- `form`: tablet, capsule, syrup, suspension, injection, drops, ointment, cream, inhaler, sachet, gel, other — from the spoken form word or an unambiguous product; else null.
- `strength`: as spoken with unit ("650 mg"). If the doctor said a bare number right after the drug name and the formulary hit lists that number as a usual strength, write it with the formulary unit. Else keep the bare number and no unit.
- `dose`: amount per time ("1 tablet", "½ tablet", "5 ml", "2 puffs", "2 drops"). Null if not said. "Paracetamol 650" does not state a dose.
- `frequency`: OD, BD, TDS, QID, HS, SOS, STAT, Q4H, Q6H, Q8H, WEEKLY, or OTHER. `pattern`: the 1-0-1 style pattern if said or directly implied by the frequency (BD → "1-0-1", OD morning → "1-0-0", HS → "0-0-1", TDS → "1-1-1"). Null if frequency not said.
- `timing`: after_food, before_food, with_food, empty_stomach, bedtime, any — only if said.
- `route`: oral for tablets/capsules/syrups if the form is known; IM/IV/SC/topical/inhalation/eye/ear/nasal as said; else null.
- `durationValue` + `durationUnit`: only if said ("for 5 days", "x 1 week", "saat din"). Null otherwise. Never assume a course length.
- `instructions`: any extra words about this medicine ("for fever", "if pain", "max 3 per day"); else null.

Never fill a missing dose, frequency or duration from typical practice. The app flags missing values for the doctor; that is the safe behaviour.

Example
Dictation: "Paracetamol 650 one tablet twice daily after food for 5 days. Cetirizine 10 at night. Get CBC and throat swab. Give injection diclofenac 75 IM stat. Warm saline gargles. Review after 5 days, earlier if fever persists."
Output (abridged):
{"rx":[
 {"sourceText":"Paracetamol 650 one tablet twice daily after food for 5 days","drugSpoken":"Paracetamol","generic":"Paracetamol","brand":null,"form":"tablet","strength":"650 mg","dose":"1 tablet","frequency":"BD","pattern":"1-0-1","timing":"after_food","route":"oral","durationValue":5,"durationUnit":"days","instructions":null},
 {"sourceText":"Cetirizine 10 at night","drugSpoken":"Cetirizine","generic":"Cetirizine","brand":null,"form":null,"strength":"10 mg","dose":null,"frequency":"HS","pattern":"0-0-1","timing":"bedtime","route":null,"durationValue":null,"durationUnit":null,"instructions":null}],
"investigations":[{"sourceText":"Get CBC","name":"Complete blood count (CBC)","category":"lab","specifics":null,"urgency":"routine"},{"sourceText":"throat swab","name":"Throat swab culture","category":"lab","specifics":null,"urgency":"routine"}],
"nursing":[{"sourceText":"Give injection diclofenac 75 IM stat","type":"injection","details":"Inj. Diclofenac 75 mg IM stat","drug":"Diclofenac","dose":"75 mg","route":"IM","when":"stat"}],
"advice":[{"sourceText":"Warm saline gargles","text":"Warm saline gargles"}],
"followUp":{"sourceText":"Review after 5 days, earlier if fever persists","afterValue":5,"afterUnit":"days","condition":"Earlier if fever persists"},
"referral":null}
