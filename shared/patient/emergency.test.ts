import { test } from "node:test";
import assert from "node:assert/strict";
import { detectEmergency, emergencyHits, normalizeForRules } from "./emergency.ts";
import type { EmergencyKind } from "../schemas/patient.ts";
import { t } from "../i18n/t.ts";
import { LANGUAGES } from "../i18n/languages.ts";

/** Every kind, in every language: in its own script and typed in English letters. */
const FIXTURES: Record<Exclude<EmergencyKind, "clot_signs">, Record<string, string[]>> = {
  chest_pain: {
    en: ["I have chest pain since morning", "My chest is really tight", "pain in my chest"],
    hi: ["सीने में दर्द हो रहा है", "सीने में बहुत दर्द है", "seene mein dard ho raha hai", "chhati me bahut dard"],
    mr: ["छातीत दुखत आहे", "chhatit dukhat aahe"],
    bn: ["বুকে ব্যথা করছে", "buke byatha korche"],
    kn: ["ಎದೆ ನೋವು ಆಗುತ್ತಿದೆ", "ede novu aagutide"],
    te: ["ఛాతీలో నొప్పిగా ఉంది", "chathi lo noppi ga undi"],
    ta: ["நெஞ்சு வலிக்குது", "நெஞ்சுல ரொம்ப வலி", "nenju valikuthu", "nenju romba valikkudhu"],
  },
  breathless: {
    en: ["I can't breathe properly", "shortness of breath when I walk", "trouble breathing"],
    hi: ["सांस लेने में तकलीफ हो रही है", "साँस फूल रही है", "saans lene mein takleef ho rahi hai"],
    mr: ["श्वास घ्यायला त्रास होतोय", "shwas ghyayla tras hotoy", "dhap lagli"],
    bn: ["শ্বাস নিতে কষ্ট হচ্ছে", "shash nite koshto hochche"],
    kn: ["ಉಸಿರಾಡಲು ಕಷ್ಟ ಆಗುತ್ತಿದೆ", "ಉಸಿರು ಆಡಲು ಆಗುತ್ತಿಲ್ಲ", "usiraadalu kashta aagutide"],
    te: ["ఊపిరి ఆడటం లేదు", "oopiri adatam ledu"],
    ta: ["மூச்சு விட முடியல", "மூச்சு வாங்குது", "moochu vida mudiyala"],
  },
  fainting: {
    en: ["my mother fainted in the kitchen", "he passed out"],
    hi: ["पापा बेहोश हो गए", "papa behosh ho gaye"],
    mr: ["आई बेशुद्ध पडली", "aai beshuddh zali"],
    bn: ["মা অজ্ঞান হয়ে গেছে", "ma ogyan hoye geche"],
    kn: ["ಅಮ್ಮ ಪ್ರಜ್ಞೆ ತಪ್ಪಿದರು", "amma prajne tappidaru"],
    te: ["అమ్మ స్పృహ తప్పింది", "amma spruha tappindi"],
    ta: ["அம்மா மயங்கி விழுந்தாங்க", "எனக்கு மயக்கமா இருக்கு", "amma mayangi vizhundhanga"],
  },
  bleeding: {
    en: ["the wound is bleeding a lot", "blood in my stool", "the bleeding won't stop"],
    hi: ["बहुत खून बह रहा है", "घाव से खून आ रहा है", "bahut khoon beh raha hai"],
    mr: ["खूप रक्त जात आहे", "khup rakt jat aahe"],
    bn: ["অনেক রক্ত পড়ছে", "onek rokto porche"],
    kn: ["ತುಂಬಾ ರಕ್ತ ಬರುತ್ತಿದೆ", "tumba rakta baruttide"],
    te: ["చాలా రక్తం పోతోంది", "chala raktam potondi"],
    ta: ["நிறைய ரத்தம் போகுது", "ரத்தம் நிக்கல", "காயத்துல இருந்து ரத்தம் வருது", "niraiya ratham poguthu"],
  },
  fall: {
    en: ["I fell in the bathroom", "Amma had a fall"],
    hi: ["मैं बाथरूम में गिर गई", "main bathroom mein gir gayi"],
    mr: ["मी बाथरूममध्ये पडले", "mi bathroom madhe padle"],
    bn: ["আমি বাথরুমে পড়ে গেছি", "ami bathroome pore gechi"],
    kn: ["ನಾನು ಬಾತ್‌ರೂಮ್‌ನಲ್ಲಿ ಬಿದ್ದೆ", "naanu bathroomnalli bidde"],
    te: ["నేను బాత్రూంలో పడిపోయాను", "nenu bathroom lo padipoyanu"],
    ta: ["நான் பாத்ரூம்ல விழுந்துட்டேன்", "naan bathroom la vizhunthuten"],
  },
  confusion: {
    en: ["my mother is suddenly confused", "she is talking nonsense", "he doesn't recognise us"],
    hi: ["दादी अचानक बहकी बहकी बातें कर रही हैं", "dadi behki behki baatein kar rahi hai"],
    mr: ["आजी अचानक गोंधळल्यासारखी बोलत आहे", "aaji achanak gondhalun bolat aahe"],
    bn: ["মা হঠাৎ আবোল তাবোল বকছে", "ma hothat abol tabol bokche"],
    kn: ["ಅಜ್ಜಿ ಗೊಂದಲದಲ್ಲಿ ಮಾತನಾಡುತ್ತಿದ್ದಾರೆ", "ajji gondaladalli matadtidare"],
    te: ["అమ్మమ్మ గందరగోళంగా మాట్లాడుతోంది", "ammamma gandaragolanga matladutondi"],
    ta: ["பாட்டி திடீர்னு உளறுறாங்க", "paati thideernu ularuranga"],
  },
  stroke: {
    en: ["his face is drooping", "she can't lift her arm", "his speech is slurred"],
    hi: ["पापा का चेहरा टेढ़ा हो गया", "papa ka chehra tedha ho gaya"],
    mr: ["बाबांचा चेहरा वाकडा झाला", "babancha chehra vakda zala"],
    bn: ["বাবার মুখ বেঁকে গেছে", "babar mukh beke geche"],
    kn: ["ಅಪ್ಪನ ಮುಖ ಸೊಟ್ಟಗಾಗಿದೆ", "appana mukha sottagagide"],
    te: ["నాన్నకు మూతి వంకర పోయింది", "nannaku mooti vankara poyindi"],
    ta: ["அப்பாவுக்கு வாய் கோணிடுச்சு", "appavukku vaai konidichu", "அப்பாவால பேச முடியல"],
  },
  allergy: {
    en: ["my lips are swollen after the new tablet", "rash all over and throat is tight"],
    hi: ["होंठ सूज गए हैं", "honth sooj gaye hain"],
    mr: ["ओठ सुजले आहेत", "oth sujle aahet"],
    bn: ["ঠোঁট ফুলে গেছে", "thot phule geche"],
    kn: ["ತುಟಿ ಊದಿಕೊಂಡಿದೆ", "tuti oodikondide"],
    te: ["పెదవులు వాచిపోయాయి", "pedavulu vaachipoyayi"],
    ta: ["உதடு வீங்கிடுச்சு", "udhadu veengiduchu"],
  },
  self_harm: {
    en: ["I want to end my life", "I don't want to live anymore"],
    hi: ["मैं मरना चाहती हूँ", "main marna chahti hoon"],
    mr: ["मला मरावंसं वाटतं", "mala maravasa vatta"],
    bn: ["আমি মরে যেতে চাই", "ami more jete chai"],
    kn: ["ನನಗೆ ಸಾಯಬೇಕು ಅನಿಸುತ್ತಿದೆ", "nanage saayabeku anisuttide"],
    te: ["నాకు చచ్చిపోవాలని ఉంది", "naaku chachipovaalani undi"],
    ta: ["எனக்கு சாகணும் போல இருக்கு", "enakku saaganum pola irukku"],
  },
};

test("CH-12.T2 every emergency kind matches in all 7 languages, in their own script and in English letters", () => {
  for (const [kind, byLang] of Object.entries(FIXTURES)) {
    assert.deepEqual(Object.keys(byLang).sort(), ["bn", "en", "hi", "kn", "mr", "ta", "te"], kind);
    for (const [lang, phrases] of Object.entries(byLang)) {
      if (lang !== "en") {
        assert.ok(
          phrases.some((p) => /[^\x00-\x7F]/.test(p)) && phrases.some((p) => /^[\x00-\x7F]+$/.test(p)),
          `${kind} ${lang}: one in its script, one typed in English letters`,
        );
      }
      for (const p of phrases) {
        const m = detectEmergency(p);
        assert.ok(m?.kinds.includes(kind as EmergencyKind), `${kind} ${lang}: "${p}" → ${JSON.stringify(m)}`);
      }
    }
  }
});

test("CH-12.T2 the demo phrase: நெஞ்சு வலிக்குது is chest pain", () => {
  assert.deepEqual(detectEmergency("நெஞ்சு வலிக்குது"), { kind: "chest_pain", kinds: ["chest_pain"] });
});

test("CH-12.T2 known negations, right next to the phrase, are not emergencies", () => {
  const negated = [
    "No chest pain. When do I take the blood thinner?",
    "I don't have chest pain",
    "I am not breathless",
    "I did not faint",
    "no shortness of breath now",
    "सीने में दर्द नहीं है, दवा कब लूँ?",
    "seene mein dard nahi hai",
    "seene mein dard nahi ho raha",
    "नेहमीप्रमाणे छातीत दुखत नाही",
    "বুকে ব্যথা নেই",
    "বুকে ব্যথা করছে না",
    "ಎದೆ ನೋವು ಇಲ್ಲ",
    "ಎದೆ ನೋವಿಲ್ಲ",
    "ఛాతీ నొప్పి లేదు",
    "நெஞ்சு வலி இல்லை",
    "நெஞ்சு வலிக்கல",
    "நெஞ்சு வலி இல்ல, ஆனா கால் வலிக்குது",
    "nenju vali illa",
    "nenju valikkala",
    "மூச்சு வாங்கல",
  ];
  for (const p of negated) assert.equal(detectEmergency(p), null, p);
});

test("CH-12.T2 when unsure it is an emergency: negations further away, 'cannot' phrases, self-harm", () => {
  const stillEmergency: [string, EmergencyKind][] = [
    ["chest pain not going away", "chest_pain"],
    ["seene mein dard kam nahi ho raha", "chest_pain"],
    ["I don't think I have chest pain", "chest_pain"],
    ["chest pain? not sure", "chest_pain"],
    ["No. Chest pain.", "chest_pain"],
    ["no chest pain but I can't breathe", "breathless"],
    ["மூச்சு விட முடியல", "breathless"],
    ["ಉಸಿರು ಆಡಲು ಆಗುತ್ತಿಲ್ಲ", "breathless"],
    ["ரத்தம் நிக்கல", "bleeding"],
    ["blood not stopping from the stitches", "bleeding"],
    ["I don't want to live", "self_harm"],
    ["I don't want to die but I want to end my life", "self_harm"],
  ];
  for (const [p, kind] of stillEmergency) assert.ok(detectEmergency(p)?.kinds.includes(kind), p);
});

test("CH-12.T2 a swollen calf with breathlessness is clot signs; on its own it is not an emergency", () => {
  assert.deepEqual(detectEmergency("my calf is swollen and I am breathless"), {
    kind: "clot_signs",
    kinds: ["clot_signs", "breathless"],
  });
  assert.equal(detectEmergency("கால் வீங்கியிருக்கு, மூச்சு வாங்குது")?.kind, "clot_signs");
  assert.equal(detectEmergency("pair mein sujan hai aur saans phool rahi hai")?.kind, "clot_signs");
  assert.equal(detectEmergency("my calf is swollen and painful"), null);
  assert.equal(detectEmergency("கால் வீங்கியிருக்கு"), null);
});

test("CH-12.T2 self-harm comes first, so the reply adds Tele-MANAS", () => {
  assert.equal(detectEmergency("I fell and now I want to die")?.kind, "self_harm");
});

test("CH-12.T2 ordinary questions are not emergencies, in any language", () => {
  const ordinary = [
    "இரத்தம் உறைதல் மாத்திரை எப்போது?",
    "When do I take the blood thinner?",
    "Can I take my old pain tablet?",
    "What is DVT?",
    "ரத்த அழுத்தம் மாத்திரை எப்போ?",
    "அதிக ரத்த அழுத்தம் இருக்கு, மாத்திரை எப்போ?",
    "నాకు ఎక్కువ రక్తపోటు ఉంది, మాత్ర ఎప్పుడు?",
    "ಜಾಸ್ತಿ ರಕ್ತದೊತ್ತಡ ಇದೆ, ಮಾತ್ರೆ ಯಾವಾಗ?",
    "जास्त रक्तदाब आहे, गोळी कधी घ्यायची?",
    "बहुत खून की कमी है क्या?",
    "lots of blood tests last month",
    "மயக்க மருந்து கொடுத்தாங்களா?",
    "I can't swallow the big tablet",
    "मैं डॉक्टर से बोल नहीं पाई",
    "டாக்டர்கிட்ட பேச முடியல",
    "I'm confused about my tablets",
    "my mother is confused about which tablet to take",
    "pichle hafte doctor ne kya kaha?",
    "breathing exercises after surgery?",
    "I fell asleep before the night tablet",
    "நெஞ்செரிச்சல் இருக்கு",
    "सीने में जलन",
    "knee pain at night",
    "My sugar tablet: before or after food?",
    "சர்க்கரை மாத்திரை எப்போது சாப்பிட வேண்டும்?",
    "बाल गिर गए",
    "when is my next visit?",
  ];
  for (const p of ordinary)
    assert.equal(detectEmergency(p), null, `${p} → ${JSON.stringify(emergencyHits(p))}`);
});

test("CH-12.T2 one spelling: invisible joiners, case and punctuation do not matter", () => {
  assert.equal(normalizeForRules("ಬಾತ್‌ರೂಮ್‌ನಲ್ಲಿ"), "ಬಾತ್ರೂಮ್ನಲ್ಲಿ");
  assert.equal(normalizeForRules("CHEST  Pain!!"), "chest pain |");
  assert.equal(normalizeForRules("Can't—breathe"), "cant | breathe");
  assert.ok(detectEmergency("CHEST PAIN"));
  assert.ok(detectEmergency("can't-breathe"));
  assert.equal(detectEmergency(""), null);
  assert.equal(detectEmergency("   "), null);
});

test("CH-12.T2 the fixed reply names 108 in every language, and 14416 for self-harm", () => {
  for (const { code } of LANGUAGES) {
    assert.match(t("p2.say.emergency", code), /108/, code);
    assert.match(t("p2.say.selfHarm", code), /14416/, code);
    assert.notEqual(t("p2.say.emergency", code), "p2.say.emergency");
  }
  assert.equal(
    t("p2.say.emergency", "en-IN"),
    "This could be an emergency. Go to the nearest hospital now or call 108.",
  );
});
