import { test } from "node:test";
import assert from "node:assert/strict";
import { asks, attributeLine, splitUtterances, type SpeakerContext } from "./speaker-rules.ts";

/** One untagged line → [speaker, text, label?] for each voice found in it. */
type Want = [speaker: "doctor" | "patient" | "companion", text: string, label?: string | null];
const voices = (line: string, ctx?: SpeakerContext, lang?: string) =>
  attributeLine(line, ctx, { lang }).map((u): Want => [u.speaker, u.text, u.label]);
const one = (speaker: Want[0], line: string, label: string | null = null): Want[] => [[speaker, line, label]];

const CASES: [name: string, line: string, want: Want[], ctx?: SpeakerContext, lang?: string][] = [
  // English
  [
    "English: a question with a '?' is the doctor",
    "How many days have you had fever?",
    one("doctor", "How many days have you had fever?"),
  ],
  [
    "English: 'I have …' is the patient",
    "I have fever since three days",
    one("patient", "I have fever since three days"),
  ],
  [
    "English: 'since three days' is an answer, not a question",
    "since three days fever and body pain",
    one("patient", "since three days fever and body pain"),
  ],
  [
    "English: question then answer with no punctuation",
    "how many days fever three days",
    [
      ["doctor", "how many days fever", null],
      ["patient", "three days", null],
    ],
  ],
  [
    "English: 'any cough no' is two voices",
    "any cough no",
    [
      ["doctor", "any cough", null],
      ["patient", "no", null],
    ],
  ],
  [
    "English: an exam command is the doctor",
    "Open your mouth and say aah",
    one("doctor", "Open your mouth and say aah"),
  ],
  [
    "English: advice then the patient's 'ok doctor'",
    "Take this tablet twice daily after food ok doctor",
    [
      ["doctor", "Take this tablet twice daily after food", null],
      ["patient", "ok doctor", null],
    ],
  ],
  [
    "English: follow-up advice is the doctor",
    "Come back after a week",
    one("doctor", "Come back after a week"),
  ],
  [
    "English: vitals dictated are the doctor",
    "BP 140 by 90 pulse 88 SpO2 98",
    one("doctor", "BP 140 by 90 pulse 88 SpO2 98"),
  ],
  [
    "English: negations are still the patient's answer",
    "No fever, no cough",
    one("patient", "No fever, no cough"),
  ],
  [
    "English: 'no oily food' is advice",
    "no oily food for one week",
    one("doctor", "no oily food for one week"),
  ],
  [
    "English: the patient's own question, said to the doctor",
    "Doctor, can I eat rice?",
    one("patient", "Doctor, can I eat rice?"),
  ],
  [
    "English: third person about the patient is a companion",
    "she has fever since yesterday and she is not eating",
    one("companion", "she has fever since yesterday and she is not eating"),
  ],
  [
    "English: 'give her this syrup' is the doctor, not a companion",
    "give her this syrup twice daily",
    one("doctor", "give her this syrup twice daily"),
  ],
  // A father for a 6-year-old girl
  [
    "Child, 6: 'my daughter …' is a parent",
    "My daughter has had fever for two days",
    one("companion", "My daughter has had fever for two days", "Parent"),
    { patientAgeYears: 6 },
  ],
  [
    "Child, 6: 'he is not eating' is a companion",
    "he is not eating anything since morning",
    one("companion", "he is not eating anything since morning"),
    { patientAgeYears: 6 },
  ],
  [
    "Child, 6: the child's own 'my tummy' is still the patient",
    "my tummy is paining",
    one("patient", "my tummy is paining"),
    { patientAgeYears: 6 },
  ],
  // A son for his 70-year-old mother; a wife for her husband
  [
    "Elderly, 70: 'my mother has knee pain' is her son or daughter",
    "my mother has knee pain for two months",
    one("companion", "my mother has knee pain for two months", "Son or daughter"),
    { patientAgeYears: 70 },
  ],
  [
    "Spouse: 'my husband …' is his wife",
    "my husband has chest pain since morning",
    one("companion", "my husband has chest pain since morning", "Wife"),
  ],
  [
    "Spouse: 'my wife …' is her husband",
    "my wife is having headache from yesterday",
    one("companion", "my wife is having headache from yesterday", "Husband"),
  ],
  [
    "Family history: 'my mother also has diabetes' is the patient",
    "my mother also has diabetes",
    one("patient", "my mother also has diabetes"),
    { patientAgeYears: 35 },
  ],
  // Tanglish, romanised
  [
    "Tanglish: '?' then the answer",
    "evlo naal fever? moonu naal",
    [
      ["doctor", "evlo naal fever?", null],
      ["patient", "moonu naal", null],
    ],
  ],
  [
    "Tanglish: the same with no punctuation",
    "evlo naal fever moonu naal",
    [
      ["doctor", "evlo naal fever", null],
      ["patient", "moonu naal", null],
    ],
  ],
  [
    "Tanglish: 'enakku …' is the patient",
    "enakku rendu naala thalai vali",
    one("patient", "enakku rendu naala thalai vali"),
  ],
  [
    "Tanglish: 'naakku kaattunga' is the doctor",
    "vaaya thirandhu naakku kaattunga",
    one("doctor", "vaaya thirandhu naakku kaattunga"),
  ],
  [
    "Tanglish: 'saapdunga' is the doctor",
    "indha maathirai rendu vela saapdunga",
    one("doctor", "indha maathirai rendu vela saapdunga"),
  ],
  [
    "Tanglish: 'avalukku …' is a companion",
    "avalukku nethu irundhu kaichal",
    one("companion", "avalukku nethu irundhu kaichal"),
    { patientAgeYears: 6 },
  ],
  [
    "Tanglish: 'en ponnukku …' is a parent",
    "en ponnukku moonu naala kaichal",
    one("companion", "en ponnukku moonu naala kaichal", "Parent"),
  ],
  [
    "Tanglish: 'sugar irukka illa' is a question and a no",
    "sugar irukka illa",
    [
      ["doctor", "sugar irukka", null],
      ["patient", "illa", null],
    ],
  ],
  // Tamil script
  [
    "Tamil script: question then answer",
    "காய்ச்சல் எத்தனை நாளா இருக்கு மூணு நாளா",
    [
      ["doctor", "காய்ச்சல் எத்தனை நாளா இருக்கு", null],
      ["patient", "மூணு நாளா", null],
    ],
  ],
  [
    "Tamil script: 'என் பொண்ணுக்கு …' is a parent",
    "என் பொண்ணுக்கு ரெண்டு நாளா காய்ச்சல்",
    one("companion", "என் பொண்ணுக்கு ரெண்டு நாளா காய்ச்சல்", "Parent"),
  ],
  ["Tamil script: 'எனக்கு …' is the patient", "எனக்கு தலை வலி", one("patient", "எனக்கு தலை வலி")],
  [
    "Tamil script: 'சாப்பிடுங்க' is the doctor",
    "இந்த மாத்திரை சாப்பிடுங்க",
    one("doctor", "இந்த மாத்திரை சாப்பிடுங்க"),
  ],
  // Hinglish, romanised
  [
    "Hinglish: question then answer with no punctuation",
    "kitne din se bukhar hai teen din se",
    [
      ["doctor", "kitne din se bukhar hai", null],
      ["patient", "teen din se", null],
    ],
  ],
  [
    "Hinglish: 'kya hua' then 'mujhe …'",
    "kya hua mujhe bukhar hai",
    [
      ["doctor", "kya hua", null],
      ["patient", "mujhe bukhar hai", null],
    ],
  ],
  [
    "Hinglish: 'mujhe …' is the patient",
    "mujhe do din se sar dard hai",
    one("patient", "mujhe do din se sar dard hai"),
  ],
  [
    "Hinglish: 'khaiye' is the doctor",
    "ye tablet din mein do baar khaiye",
    one("doctor", "ye tablet din mein do baar khaiye"),
  ],
  [
    "Hinglish: 'usko …' is a companion",
    "usko kal raat se ulti ho rahi hai",
    one("companion", "usko kal raat se ulti ho rahi hai"),
    { patientAgeYears: 4 },
  ],
  [
    "Hinglish: 'meri beti ko …' is a parent",
    "meri beti ko teen din se bukhar hai",
    one("companion", "meri beti ko teen din se bukhar hai", "Parent"),
  ],
  ["Hinglish: 'khansi nahi hai' is the patient's no", "khansi nahi hai", one("patient", "khansi nahi hai")],
  [
    "Hinglish: a negative question is not split at its 'nahi'",
    "kya dawai nahi li",
    one("doctor", "kya dawai nahi li"),
  ],
  // Hindi, Devanagari
  [
    "Hindi: question then answer",
    "बुखार कब से है तीन दिन से",
    [
      ["doctor", "बुखार कब से है", null],
      ["patient", "तीन दिन से", null],
    ],
  ],
  [
    "Hindi: 'मेरे पति को …' is his wife",
    "मेरे पति को सीने में दर्द है",
    one("companion", "मेरे पति को सीने में दर्द है", "Wife"),
  ],
  ["Hindi: 'लीजिए' is the doctor", "यह दवा दिन में दो बार लीजिए", one("doctor", "यह दवा दिन में दो बार लीजिए")],
  ["Hindi: 'मुझे खांसी है' is the patient", "मुझे खांसी है", one("patient", "मुझे खांसी है")],
  [
    "Hindi: 'मेरी माँ को …' is her son or daughter",
    "मेरी माँ को घुटने में दर्द है",
    one("companion", "मेरी माँ को घुटने में दर्द है", "Son or daughter"),
    { patientAgeYears: 70 },
  ],
  // Kannada
  [
    "Kanglish: 'nanage …' is the patient",
    "nanage eradu dinadinda jwara",
    one("patient", "nanage eradu dinadinda jwara"),
  ],
  [
    "Kanglish: 'nanna magalige …' is a parent",
    "nanna magalige jwara ide",
    one("companion", "nanna magalige jwara ide", "Parent"),
  ],
  ["Kannada script: 'ತಗೊಳ್ಳಿ' is the doctor", "ಈ ಮಾತ್ರೆ ತಗೊಳ್ಳಿ", one("doctor", "ಈ ಮಾತ್ರೆ ತಗೊಳ್ಳಿ")],
  ["Kanglish: 'avanige …' is a companion", "avanige jwara ide", one("companion", "avanige jwara ide")],
  // Telugu
  [
    "Telugu: 'naaku …' is the patient",
    "naaku rendu rojula nundi jwaram",
    one("patient", "naaku rendu rojula nundi jwaram"),
  ],
  [
    "Telugu: 'veskondi' is the doctor",
    "ee tablet roju rendu sarlu veskondi",
    one("doctor", "ee tablet roju rendu sarlu veskondi"),
  ],
  [
    "Telugu: 'maa ammayi ki …' is a parent",
    "maa ammayi ki jwaram vachindi",
    one("companion", "maa ammayi ki jwaram vachindi", "Parent"),
  ],
  [
    "Telugu script: question then answer",
    "ఎన్ని రోజుల నుండి జ్వరం మూడు రోజులు",
    [
      ["doctor", "ఎన్ని రోజుల నుండి జ్వరం", null],
      ["patient", "మూడు రోజులు", null],
    ],
  ],
  [
    "Telugu script: 'నాకు …' with 'నుండి' is still the patient",
    "నాకు మూడు రోజుల నుండి జ్వరం",
    one("patient", "నాకు మూడు రోజుల నుండి జ్వరం"),
  ],
  // Several voices in one line
  [
    "Multi-voice: two questions, two answers, no punctuation",
    "how many days fever three days any cough no",
    [
      ["doctor", "how many days fever", null],
      ["patient", "three days", null],
      ["doctor", "any cough", null],
      ["patient", "no", null],
    ],
  ],
  [
    "Multi-voice: punctuated question and answer pairs",
    "Any fever? No. Any cough? Yes, dry cough",
    [
      ["doctor", "Any fever?", null],
      ["patient", "No.", null],
      ["doctor", "Any cough?", null],
      ["patient", "Yes, dry cough", null],
    ],
  ],
  [
    "One voice, two sentences: kept as one utterance",
    "I have fever. Also headache since morning.",
    one("patient", "I have fever. Also headache since morning."),
  ],
  [
    "An infant (8 months) cannot speak: what is said about her is a companion",
    "fever since two days and not feeding well",
    one("companion", "fever since two days and not feeding well"),
    { patientAgeYears: 0.7 },
  ],
  [
    "Bengali 'or' is a companion only in Bengali",
    "or jor hoyeche",
    one("companion", "or jor hoyeche"),
    undefined,
    "bn-IN",
  ],
  [
    "English 'or' is not a companion",
    "two or three days",
    one("patient", "two or three days"),
    undefined,
    "en-IN",
  ],
];

for (const [name, line, want, ctx, lang] of CASES) {
  test(`speaker rules — ${name}`, () => assert.deepEqual(voices(line, ctx, lang), want));
}

test("speaker rules — a 'Dictora next' command line is left alone", () => {
  assert.deepEqual(splitUtterances("Dictora next"), ["Dictora next"]);
  assert.deepEqual(splitUtterances("Dictora go to prescription. How many days fever"), [
    "Dictora go to prescription. How many days fever",
  ]);
});

test("speaker rules — question detection, moved here from the Q&A rules", () => {
  assert.ok(asks("since when do you have fever"));
  assert.ok(!asks("since two days fever"));
  assert.ok(asks("fever evlo naal irukku"));
  assert.ok(asks("saapteengala"));
  assert.ok(!asks("कोई नहीं"));
  assert.ok(asks("कोई दवाई ले रहे हैं"));
});

const MORE: [name: string, line: string, want: Want[], ctx?: SpeakerContext][] = [
  [
    "the patient's question ending in 'doctor sahab' is not split",
    "is it serious doctor sahab",
    one("patient", "is it serious doctor sahab"),
  ],
  ["a BP reading said alone is the doctor", "BP is 130 by 80", one("doctor", "BP is 130 by 80")],
  [
    "Hinglish: an answer, then 'aur kya'",
    "do din se khansi hai aur kya kya hai",
    [
      ["patient", "do din se khansi hai", null],
      ["doctor", "aur kya kya hai", null],
    ],
  ],
  [
    "Hinglish: 'pet mein dard hai kab se hai' is the doctor's one question; only the answer is split off",
    "pet mein dard hai kab se hai do din se",
    [
      ["doctor", "pet mein dard hai kab se hai", null],
      ["patient", "do din se", null],
    ],
  ],
  [
    "Hinglish: 'bukhar hai kitne din se' stays one doctor turn; only the answer is split off",
    "bukhar hai kitne din se teen din se",
    [
      ["doctor", "bukhar hai kitne din se", null],
      ["patient", "teen din se", null],
    ],
  ],
  [
    "Hindi: 'खांसी है कब से' stays one doctor turn; only the answer is split off",
    "खांसी है कब से दो दिन से",
    [
      ["doctor", "खांसी है कब से", null],
      ["patient", "दो दिन से", null],
    ],
  ],
  [
    "Hinglish: the patient's own 'kab tak' is not the doctor",
    "dard hai kab tak theek hoga",
    one("patient", "dard hai kab tak theek hoga"),
  ],
  [
    "Tanglish: 'ammaku …' for a 70-year-old is her son or daughter",
    "ammaku mutti vali rendu maasama",
    one("companion", "ammaku mutti vali rendu maasama", "Son or daughter"),
    { patientAgeYears: 70 },
  ],
  [
    "English: 'how much water … two litres' is a question and its answer",
    "how much water do you drink two litres",
    [
      ["doctor", "how much water do you drink", null],
      ["patient", "two litres", null],
    ],
  ],
];
for (const [name, line, want, ctx] of MORE) {
  test(`speaker rules — ${name}`, () => assert.deepEqual(voices(line, ctx), want));
}

// From review: Hindi lines the first rules got wrong.
const REVIEW: [name: string, line: string, want: Want[], ctx?: SpeakerContext, lang?: string][] = [
  [
    "Hindi 'karunga' is the patient's 'I will', not a Tamil command",
    "theek hai main kal se walk karunga",
    one("patient", "theek hai main kal se walk karunga"),
    undefined,
    "hi-IN",
  ],
  [
    "Hindi 'aaunga' is the patient's 'I will come'",
    "ek hafte baad dikhane aaunga",
    one("patient", "ek hafte baad dikhane aaunga"),
    undefined,
    "hi-IN",
  ],
  [
    "Hindi 'chalunga' is the patient's",
    "main roz subah chalunga",
    one("patient", "main roz subah chalunga"),
    undefined,
    "hi-IN",
  ],
  [
    "Tamil 'saapdunga' in a Tamil line is still the doctor",
    "indha maathirai saapdunga",
    one("doctor", "indha maathirai saapdunga"),
    undefined,
    "ta-IN",
  ],
  [
    "Hindi 'खांसी है कब से' is one doctor question",
    "खांसी है कब से",
    one("doctor", "खांसी है कब से"),
    undefined,
    "hi-IN",
  ],
  [
    "Hinglish 'bukhar hai kitne din se' is one doctor question",
    "bukhar hai kitne din se",
    one("doctor", "bukhar hai kitne din se"),
    undefined,
    "hi-IN",
  ],
  [
    "Hinglish 'bukhar hai kab se' is one doctor question",
    "bukhar hai kab se",
    one("doctor", "bukhar hai kab se"),
    undefined,
    "hi-IN",
  ],
  [
    "an adult's 'wo dawai …' is the patient",
    "wo dawai khane ke baad pet mein jalan hoti hai",
    one("patient", "wo dawai khane ke baad pet mein jalan hoti hai"),
    { patientAgeYears: 40 },
    "hi-IN",
  ],
  [
    "'iske baad …' is the patient",
    "iske baad dard badh gaya",
    one("patient", "iske baad dard badh gaya"),
    undefined,
    "hi-IN",
  ],
  [
    "an adult's 'uske baad …' is the patient",
    "uske baad bukhar aaya",
    one("patient", "uske baad bukhar aaya"),
    { patientAgeYears: 40 },
    "hi-IN",
  ],
  [
    "Hindi 'use lene se …' is the patient, not an English 'use' command",
    "use lene se aaram mila",
    one("patient", "use lene se aaram mila"),
    undefined,
    "hi-IN",
  ],
  [
    "'vo tablet …' is the patient",
    "vo tablet khatam ho gayi",
    one("patient", "vo tablet khatam ho gayi"),
    undefined,
    "hi-IN",
  ],
  [
    "'wo khana nahi kha raha' for a 5-year-old is a companion",
    "wo khana nahi kha raha hai",
    one("companion", "wo khana nahi kha raha hai"),
    { patientAgeYears: 5 },
    "hi-IN",
  ],
  [
    "'please give me …' is the patient's request",
    "please give me some medicine for sleep",
    one("patient", "please give me some medicine for sleep"),
    undefined,
    "en-IN",
  ],
  [
    "'mujhe … dijiye' is the patient's request",
    "mujhe neend ki dawai dijiye",
    one("patient", "mujhe neend ki dawai dijiye"),
    undefined,
    "hi-IN",
  ],
  [
    "'enakku … kudunga' is the patient's request",
    "enakku thookkam varala maathirai kudunga",
    one("patient", "enakku thookkam varala maathirai kudunga"),
    undefined,
    "ta-IN",
  ],
  [
    "'doctor koi dawai dijiye' is the patient's request",
    "doctor koi dawai dijiye",
    one("patient", "doctor koi dawai dijiye"),
    undefined,
    "hi-IN",
  ],
  [
    "'I will start …' is the patient",
    "I will start walking from tomorrow",
    one("patient", "I will start walking from tomorrow"),
    undefined,
    "en-IN",
  ],
  [
    "'I will send …' is the patient",
    "I will send the reports on WhatsApp",
    one("patient", "I will send the reports on WhatsApp"),
    undefined,
    "en-IN",
  ],
  [
    "'I'll check your BP' is still the doctor",
    "I'll check your BP",
    one("doctor", "I'll check your BP"),
    undefined,
    "en-IN",
  ],
  [
    "a 'when' clause stays in its question",
    "does it hurt when I press here",
    one("doctor", "does it hurt when I press here"),
    undefined,
    "en-IN",
  ],
  [
    "an 'if' clause stays in its question",
    "do you get pain if I touch here",
    one("doctor", "do you get pain if I touch here"),
    undefined,
    "en-IN",
  ],
  [
    "the patient's 'when I walk' stays with her words",
    "pain since two days when I walk",
    one("patient", "pain since two days when I walk"),
    undefined,
    "en-IN",
  ],
];
for (const [name, line, want, ctx, lang] of REVIEW) {
  test(`speaker rules (review) — ${name}`, () => assert.deepEqual(voices(line, ctx, lang), want));
}

test("speaker rules (review) — Hindi first-person futures in -unga are never a doctor's command", () => {
  for (const verb of [
    "karunga",
    "aaunga",
    "jaunga",
    "lunga",
    "dunga",
    "rakhunga",
    "karwaunga",
    "chalunga",
    "khaunga",
  ]) {
    for (const lang of ["hi-IN", undefined]) {
      assert.deepEqual(
        voices(`kal subah ${verb}`, undefined, lang),
        one("patient", `kal subah ${verb}`),
        `${verb} ${lang}`,
      );
    }
  }
});
