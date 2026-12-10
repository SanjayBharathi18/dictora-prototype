---
title: P5 privacy law check (India)
purpose: What Indian law and official guidance say about showing de-identified past cases to other patients and doctors (idea P5), and the masking rules that follow.
read-when: Before writing or building anything for P5 (patients like this one), its seed data, or its consent flows.
owns: the P5 masking checklist and its legal basis
status: Research input, 10 Dec 2026. Not legal advice; section numbers were checked against the primary texts linked in §4.
---

# P5 privacy law check (India)

**Status on 10 Dec 2026.** The DPDP Act's main duties (ss.3–17) and most of the DPDP Rules start on **13 May
2027**, 18 months after G.S.R. 843(E)/846(E) of 13 Nov 2025. The consent-manager provisions apply from 13 Nov
2026. Until May 2027, IT Act s.43A and the SPDI Rules 2011 apply. Synthetic data that isn't derived from real
records is outside both.

**[L]** = the law requires it. **[GP]** = good practice.

## What this means for P5

1. **Demo:** synthetic patients only (P5.6), labelled as demo data (C9). The law doesn't reach them.
2. **Real use:** a past patient's case is shown only if that patient opted in, in a separate consent that isn't
   bundled with their care. Every rule in §1 applies.
3. **Open conflict:** ABDM's Health Data Management Policy lets anonymised data be shared only "in an aggregated
   form" (29.1), but P5.1 shows patients individual cases. This needs a decision and legal advice.

## 1. Masking checklist

| Field | Rule | Reason / source |
|---|---|---|
| Names (including relatives), UHID/MRN, ABHA, Aadhaar, insurance and bill numbers, phone, email, address, PIN code, locality | Drop. Show a random token that isn't derived from any ID; the key that links it back stays on the server | [L] SPDI r.6(1); IMC 7.17; DPDP r.6(1)(a) (masking, tokens). HIPAA identifiers (A), (B), (D)–(J); 164.514(c) |
| Photos, imaging, scanned reports, free text | Drop; show coded fields only | HIPAA (Q); ICMR AI 2023 §1.4 |
| Clinician names, ward or bed, occupation, caste or religion; medico-legal, VIP and staff cases | Drop the fields; leave those cases out | [GP] HIPAA (b)(2)(ii). Sweeney 2013: news stories re-identified 35 of 81 patients |
| Age | 10-year bands, top-coded (for example 70+); leave out under-18s | [L] DPDP s.9(1), r.10 (the clinical exemption, Sch.4 Pt A item 1, covers only the child's own care); HIPAA (C) |
| Dates | Drop them all. Show time since surgery in buckets (2 weeks, 6 weeks, 3 months, 1 year); leave out cases less than 6–12 months old | HIPAA (C) keeps only the year. [GP] Age plus procedure plus month is close to unique |
| Diagnosis, tests | A broad diagnosis group (3-character ICD-10); the test's name and a result band, with no values or timestamps; no genetic tests | [GP]; ICMR 2017 §2.3.4 |
| Procedure | The generic name only; drop the implant serial number and the surgeon; drop the side (left or right) if the cohort size check fails | HIPAA (M) |
| Progress | A standard scale at fixed intervals; no narrative, no unusual events, no individual deaths | [GP] |
| HIV, mental illness, termination of pregnancy, sexual and reproductive health, IVF, assault and POCSO cases, substance use, genetic conditions, transgender care | Leave these cases out | [L] HIV Act s.8; Mental Healthcare Act s.23; MTP Act s.5A |
| Cohort size | Each combination shown (age band + sex + diagnosis group + procedure + time bucket) must match at least k−1 other cases: k ≥ 5, or k ≥ 11 for small towns and rare procedures; otherwise generalise further or hide it. Round the similarity % to the nearest 5, and show nothing if there are fewer than k matches | [GP] Sweeney 2002; CMS suppresses cells of 1–10 and any value they can be derived from |
| Queries, logs, withdrawal | A search starts only from a real current patient's record, and is rate-limited. Logs are kept for at least a year. A case is removed when consent is withdrawn | [GP] for queries. [L], from May 2027: logs r.6(1)(c), (e) and r.8(3); withdrawal s.6(4), (6) |

## 2. Legal basis

- **DPDP Act and Rules.**
  - Personal data is data about someone "identifiable by or in relation to such data" (s.2(t)). The Act neither
    defines nor sets a standard for anonymisation.
  - Anonymous output is outside the Act, but producing it is processing (s.2(x)) and needs a ground under s.4.
  - s.7 doesn't fit: 7(a) covers only the original purpose, and 7(f) and 7(g) cover emergencies and epidemics.
  - The research exemption (s.17(2)(b), r.16) bars decisions specific to a data principal.
  - **So use consent** (s.6) plus notice (s.5, r.3).
  - There's no special health category: health appears only in s.7(f) and (g), and "sensitivity" only in
    designating a Significant Data Fiduciary (s.10(1)(a)).
  - Penalties go up to ₹250 crore (security) and ₹200 crore (children).
- **SPDI Rules (until May 2027).** Medical records are sensitive personal data (r.3). Use needs written consent
  for the purpose (r.5(1)), the data may be used only for that purpose (r.5(5)), and prior permission is needed
  before disclosure to a third party (r.6(1)). Whether data is identifiable is judged against what the body
  corporate holds (r.2(1)(i)).
- **Doctors.** The IMC 2002 Regulations apply, because NMC's notification of 23 Aug 2023 suspended the 2023
  Regulations.
  - Secrecy: 2.2 and 7.14.
  - 7.17: "If the identity is not to be disclosed, the consent is not needed."
  - The suspended 2023 text (Guideline 5) requires consent for clinical case discussions.
- **ABDM Health Data Management Policy** (abdm.gov.in hosts the December 2020 text).
  - It defines anonymisation and de-identification (4(a), (j)), and requires consent and purpose limitation (9,
    26.5).
  - Anonymised data may be shared only "in an aggregated form" (29.1), under NDHM and MeitY protocols (29.5),
    which we couldn't find.
  - It allows no public display (31.1–31.2).
- **ICMR 2017**, if P5 counts as research: ethics committee review; a consent waiver for de-identified
  retrospective data (5.7, Box 5.2); the least identifiable data (11.2.1). **ICMR AI guidelines 2023 §1.4:**
  prevent re-identification, and get consent before running predictive algorithms.
- **DISHA** was a 2018 draft and was never enacted.

### Consent and notice for real use

1. **Past patients whose cases are shown:** a separate written opt-in, not bundled with their care, with an r.3
   notice: the data itemised, the purpose, a link to withdraw, their rights, and how to complain.
2. **Older records:** leave them out until their patients consent.
3. **The patient viewing P5:** a notice, and their consent before their record is matched.
4. **Children:** leave them out, or get verifiable parental consent.
5. **A DPO or grievance contact** (s.8(9), (10); r.9).

## 3. Take legal advice on

1. Whether displayed de-identified cases are "personal data" (s.2(t); SPDI r.2(1)(i)).
2. Whether s.7(a), or s.17(2)(b) with r.16, can replace consent.
3. Older records, and notices under s.5(2).
4. The HDM Policy's "aggregated form" against showing individual cases.
5. Our role as a vendor (s.8(2)); hosting outside India (s.16, r.15); Significant Data Fiduciary status (s.10,
   r.13).
6. State rules, deceased patients, and ethics committee review.

## 4. Sources

- DPDP Act: https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf
- DPDP Rules: https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf
- Commencement notification: https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf
- SPDI Rules: https://indiacode.gov.in/handle/123456789/510187
- NMC, 2023 Regulations held in abeyance: https://nmc.org.in/rules-regulation-nmc/43/file
- IMC Regulations 2002: https://www.nmc.org.in/storage/cms/Ethics-Regulations-2002.pdf
- NMC Regulations 2023: https://nmc.org.in/rules-regulation-nmc/42/file
- ABDM Health Data Management Policy: https://abdm.gov.in/static/media/health_management_policy_bac9429a79.80f74bc3e039c00acd4f.pdf
- ICMR ethical guidelines 2017: https://www.icmr.gov.in/icmrobject/custom_data/pdf/resource-guidelines/ICMR_Ethical_Guidelines_2017.pdf
- ICMR AI guidelines 2023: https://www.icmr.gov.in/icmrobject/uploads/Guidelines/1724842648_ethical_guidelines_application_artificial_intelligence_biomed_rsrch_2023.pdf
- Mental Healthcare Act s.23: https://indiacode.gov.in/handle/123456789/540507
- HIV Act s.8: https://indiacode.gov.in/handle/123456789/528153
- MTP Act s.5A: https://indiacode.gov.in/handle/123456789/540119
- HIPAA de-identification (45 CFR 164.514): https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-E/section-164.514
- CMS cell-size suppression policy: https://resdac.org/articles/cms-cell-size-suppression-policy
- Sweeney 2002 (k-anonymity): https://doi.org/10.1142/S0218488502001648
- Sweeney 2013 (re-identification from news stories): https://arxiv.org/abs/1307.1370

Not used: HHS's de-identification guidance page (it blocked access). No primary source was found for the k ≥ 5
threshold, so it is marked good practice.
