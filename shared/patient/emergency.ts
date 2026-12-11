import type { EmergencyKind } from "../schemas/patient.ts";

/**
 * Emergency rules (CH-12.R1, C17, P2.8). Every question she asks is checked here first, before any AI or
 * translation runs. A match gets one fixed reply ("go to the nearest hospital now or call 108") and an
 * alert to her doctors; nothing else answers.
 *
 * The phrase lists cover the 7 languages in their own script and typed in English letters (Hinglish,
 * Tanglish, …), because people mix them. Every language's list runs on every question, whatever language
 * the app is in. When in doubt the rules say "emergency". A phrase stops counting only when it is negated
 * in one of the plain forms below, right next to it, and nothing else in the question matches:
 *
 *   English, before it, ending the clause: "no chest pain", "I am not breathless", "I did not faint"
 *   Indian languages, after it, ending the clause: "seene mein dard nahi hai", "நெஞ்சு வலி இல்லை",
 *   "நெஞ்சு வலிக்கல", "ಎದೆ ನೋವಿಲ್ಲ", "ఛాతీ నొప్పి లేదు", "বুকে ব্যথা নেই", "छातीत दुखत नाही"
 *
 * Never negated: thoughts of self-harm, and a phrase that already says "cannot" or "not stopping"
 * ("மூச்சு விட முடியல", "can't breathe", "blood won't stop"). "Chest pain not going away" and
 * "dard kam nahi ho raha" stay emergencies. A swollen calf or leg counts only together with breathlessness
 * (`clot_signs`); on its own it is a new symptom, which the intent rules send to her doctor.
 *
 * Words that also mean something ordinary are tied to their emergency sense: "much blood" needs a flowing
 * verb (so "high BP", రక్తపోటు / ರಕ್ತದೊತ್ತಡ / रक्तदाब, does not match), "மயக்க மருந்து" (anaesthesia) is
 * not fainting, "can't swallow the tablet" is not an allergy, "can't talk to the doctor" is not a stroke,
 * and "confused" counts about a person ("Amma is confused", "talking nonsense", "doesn't recognise us"),
 * not "I'm confused about my tablets".
 */

export type EmergencyMatch = {
  /** The most serious kind found: self-harm first (its reply adds Tele-MANAS), then the clot signs. */
  kind: EmergencyKind;
  /** Every kind found, not negated. */
  kinds: EmergencyKind[];
};

const PRIORITY: EmergencyKind[] = [
  "self_harm",
  "clot_signs",
  "chest_pain",
  "breathless",
  "stroke",
  "allergy",
  "bleeding",
  "fainting",
  "confusion",
  "fall",
];

type Listed = Exclude<EmergencyKind, "clot_signs">;

const r = String.raw;

/** Words such as "very" that may sit inside a phrase ("seene mein bahut dard"). */
const INT = {
  hi: r`(?:(?:बहुत|तेज़|तेज|ज़ोर\s*का|जोर\s*का|हल्का|थोड़ा|थोडा|काफी|काफ़ी)\s*)?`,
  hiR: r`(?:(?:bahut|bohot|bahot|tez|tej|zor\s*ka|jor\s*ka|halka|thoda|kafi|kaafi)\s*)?`,
  mr: r`(?:(?:खूप|जोरात|थोडं|थोडे|फार)\s*)?`,
  mrR: r`(?:(?:khup|jorat|thoda|thode|phar)\s*)?`,
  bn: r`(?:(?:খুব|ভীষণ|একটু|প্রচণ্ড)\s*)?`,
  bnR: r`(?:(?:khub|bhishon|ektu|prochondo)\s*)?`,
  kn: r`(?:(?:ತುಂಬಾ|ಸ್ವಲ್ಪ|ಜೋರಾಗಿ|ಬಹಳ)\s*)?`,
  knR: r`(?:(?:tumba|swalpa|joragi|bahala)\s*)?`,
  te: r`(?:(?:బాగా|చాలా|కొంచెం|విపరీతంగా)\s*)?`,
  teR: r`(?:(?:baaga|baga|chala|chaala|konchem)\s*)?`,
  ta: r`(?:(?:ரொம்ப|லேசா|கொஞ்சம்|அதிகமா|பயங்கரமா)\s*)?`,
  taR: r`(?:(?:romba|rombha|lesa|konjam|adhigama)\s*)?`,
  en: r`(?:(?:really|very|so|a\s*lot|badly|severely|terribly)\s*)?`,
};

/**
 * Phrases in Indian scripts, as regular-expression sources. No word boundaries: Indian-language words take
 * endings ("நெஞ்சில்", "নিঃশ্বাস"), so `\S*` lets a word carry one.
 */
const NATIVE: Record<Listed, string[]> = {
  chest_pain: [
    r`(?:सीने|सीना|छाती|दिल)\s*(?:में|मे)?\s*${INT.hi}(?:दर्द|दबाव|भारीपन|जकड़न|जकडन)`,
    r`हार्ट\s*अटैक`,
    r`दिल\s*का\s*दौरा`,
    r`छाती(?:त)?\s*${INT.mr}(?:दुख|वेदना|कळ|भरून|जड)`,
    r`हृदया?त?\s*(?:दुख|वेदना)`,
    r`हार्ट\s*अ[टॅ]+क`,
    r`বুক(?:ে)?\s*${INT.bn}(?:ব্যথা|ব্যাথা|চাপ|ভার|যন্ত্রণা)`,
    r`হার্ট\s*অ্যাটাক`,
    r`ಎದೆ(?:ಯಲ್ಲಿ)?\s*${INT.kn}(?:ನೋವ|ಬಿಗಿ|ಭಾರ)`,
    r`ಹೃದಯಾಘಾತ`,
    r`ಹಾರ್ಟ್\s*ಅಟ್ಯಾಕ್`,
    r`(?:ఛాతీ|ఛాతి|చాతీ|చాతి|గుండె)(?:\s*లో|ల్లో)?\s*${INT.te}(?:నొప్పి|బరువు|పట్టేస)`,
    r`గుండె\s*పోటు`,
    r`హార్ట్\s*[ఎఅ]టాక్`,
    r`(?:நெஞ்ச|மார்ப)\S*?\s*(?:(?:பகுதி|பக்க)\S*\s*)?${INT.ta}(?:வலி|அடை|இறுக்க|பாரம|கனம)`,
    r`மாரடைப்பு`,
    r`ஹார்ட்\s*அட்டாக்`,
  ],
  breathless: [
    r`सा[ँं]?स\s*(?:फूल|रुक|अटक|चढ़|चढ|नहीं\s*(?:ले|आ)\S*)`,
    r`सा[ँं]?स\s*ले(?:ने)?\s*(?:में|मे)\s*${INT.hi}(?:दिक्कत|तकलीफ़|तकलीफ|परेशानी|मुश्किल)`,
    r`सा[ँं]?स\s*की\s*(?:दिक्कत|तकलीफ़|तकलीफ|परेशानी)`,
    r`दम\s*घुट`,
    r`(?:श्वास|श्वसन)\S*\s*(?:घ\S*\s*)?(?:त्रास|कोंड|अडक|घेता\s*येत\s*नाही\S*)`,
    r`(?:दम|धाप)\s*लाग`,
    r`শ্বাস\S*\s*(?:কষ্ট|নিতে\s*(?:কষ্ট|পারছি\s*না|অসুবিধা))`,
    r`দম\s*বন্ধ`,
    r`হাঁপা`,
    r`ಉಸಿರ\S*\s*(?:ತೊಂದರೆ|ಕಟ್ಟ|ಕಷ್ಟ|ಆಗುತ್ತಿಲ್ಲ|ಆಡಲು\s*(?:ಆಗ|ಕಷ್ಟ)\S*|ಆಡಲಾಗ\S*)`,
    r`ಉಸಿರಾಡಲು\s*(?:ಕಷ್ಟ|ಆಗ\S*)`,
    r`ఊపిరి?\S*\s*(?:ఆడ\S*\s*లేదు|ఆడట్లేదు|ఆడటం\s*లేదు|తీసుకో\S*\s*(?:కష్ట|లేక|లేను|రావట)\S*)`,
    r`ఆయాసం`,
    r`శ్వాస\S*\s*(?:తీసుకో\S*\s*)?(?:కష్ట|ఇబ్బంది)`,
    r`மூச்ச\S*?\s*(?:விட\s*(?:முடிய\S*|கஷ்ட|சிரம)|திணற|வாங்க|இரைக்க|இரைக்கு|அடை|வர\s*மாட்ட\S*|முட்ட)`,
    r`மூச்சடைப்பு`,
  ],
  fainting: [
    r`बेहोश(?!ी\s*(?:की|का|के)\s*(?:दवा|दवाई|इंजेक्शन|सुई))`,
    r`होश\s*(?:नहीं|खो)`,
    r`बेसुध`,
    r`मूर्छ`,
    r`चक्कर\s*(?:आकर|खाकर|आके|खा\s*के)\s*गिर`,
    r`बेशुद्ध`,
    r`शुद्ध\s*हरप`,
    r`(?:भोवळ|चक्कर)\s*येऊन\s*पड`,
    r`অজ্ঞান(?!\s*কর)`,
    r`জ্ঞান\s*হার`,
    r`মূর্ছা`,
    r`মাথা\s*ঘুরে\s*পড়`,
    r`ಪ್ರಜ್ಞೆ\s*(?:ತಪ್ಪ|ಇಲ್ಲ|ಹೋಗ)`,
    r`ಮೂರ್ಛೆ`,
    r`ತಲೆ\s*ತಿರುಗಿ\s*ಬಿದ್ದ`,
    r`స్పృహ\s*(?:తప్ప|కోల్పో|లేదు|లేక)`,
    r`మూర్ఛ`,
    r`కళ్ళు\s*తిరిగి\s*పడ`,
    r`மயங்கி`,
    r`மயக்க(?!\s*(?:மருந்து|ஊசி))`,
    r`சுய\s*நினைவு\s*(?:இல்ல|இழ|தப்ப|போச்ச)\S*`,
    r`நினைவு\s*இழந்`,
    r`நினைவிழ`,
  ],
  bleeding: [
    r`(?:बहुत|ज़्यादा|ज्यादा|काफी|काफ़ी)\s*खून\s*(?:बह|निकल|आ|जा|गिर)`,
    r`खून\s*(?:बह\S*\s*)?(?:बंद\s*नहीं|रुक\s*नहीं|नहीं\s*रुक)\S*`,
    r`खून\s*की\s*उल्टी`,
    r`(?:उल्टी|खांसी|खाँसी|पेशाब|टट्टी|टांक\S*|टाँक\S*|घाव)\s*(?:में|से)\s*(?:भी\s*)?खून`,
    r`(?:मल|पखाना)\s*(?:में\s*खून|काला)`,
    r`काला\s*(?:मल|पखाना)`,
    r`ख़?ून\s*(?:आ|निकल|बह)\s*(?:रहा|रही|रहे)`,
    r`(?:खूप|जास्त)\s*(?:रक्तस्त्राव|रक्तस्राव|रक्त\s*(?:जात|येत|वाहत))`,
    r`रक्त(?:स्त्राव|स्राव)?\s*थांबत\s*नाही\S*`,
    r`रक्ताची\s*उलटी`,
    r`रक्त\s*(?:येत|जात|वाहत)\s*आहे`,
    r`(?:उलटी|लघवी|शौच|संडास|जखम|टाके|टाक्या)\S*\s*(?:मधून\s*|तून\s*)?रक्त(?!दाब)`,
    r`(?:অনেক|প্রচুর|খুব)\s*রক্ত\s*(?:পড়|যাচ্ছ|বের|বেরো)`,
    r`রক্ত\s*(?:পড়া\s*|পড়\S*\s*)?(?:বন্ধ\s*হচ্ছে\s*না|থামছে\s*না)`,
    r`রক্তক্ষরণ`,
    r`রক্ত\s*(?:পড়ছে|বেরোচ্ছে|যাচ্ছে)`,
    r`রক্ত\s*বমি`,
    r`বমি\S*\s*(?:সাথে|সঙ্গে)?\s*রক্ত`,
    r`(?:প্রস্রাব|পায়খানা|ক্ষত|সেলাই)\S*\s*(?:থেকে\s*|দিয়ে\s*)?রক্ত(?!চাপ)`,
    r`কালো\s*পায়খানা`,
    r`(?:ತುಂಬಾ|ಬಹಳ|ಜಾಸ್ತಿ)\s*ರಕ್ತ\s*(?:ಹೋಗ|ಬರ|ಸುರಿ)`,
    r`ರಕ್ತಸ್ರಾವ`,
    r`ರಕ್ತ\s*(?:ಬರುತ್ತಿದೆ|ಸುರಿಯುತ್ತಿದೆ|ಹೋಗುತ್ತಿದೆ)`,
    r`ರಕ್ತ\s*ನಿಲ್ಲುತ್ತಿಲ್ಲ`,
    r`ರಕ್ತ\s*ವಾಂತಿ`,
    r`(?:ವಾಂತಿ|ಮೂತ್ರ|ಮಲದ|ಮಲವ|ಗಾಯ|ಹೊಲಿಗೆ)\S*\s*(?:ಇಂದ\s*|ದಿಂದ\s*)?ರಕ್ತ(?!ದೊತ್ತಡ)`,
    r`ಕಪ್ಪು\s*ಮಲ`,
    r`(?:చాలా|ఎక్కువ)\s*రక్తం\s*(?:పో|కార|వస్త|వచ్చ)`,
    r`రక్తస్రావ`,
    r`రక్తం\s*(?:వస్తోంది|వస్తుంది|కారుతోంది|పోతోంది)`,
    r`రక్తం\s*(?:కారడం\s*)?ఆగ(?:డం\s*లేదు|ట్లేదు|టం\s*లేదు)`,
    r`రక్త(?:పు|ం)\s*వాంతి`,
    r`(?:వాంతి|మూత్రం|మలం|గాయం|కుట్ల|కుట్లు)\S*\s*(?:నుంచి\s*|నుండి\s*)?రక్త(?!పోటు)`,
    r`నల్ల\S*\s*మలం`,
    r`(?:நிறைய|அதிகமா|ரொம்ப|அதிக)\s*(?:இ)?ரத்தம்\s*(?:போ|வருது|வருகிறது|வர்ற|கொட்டு|வடி)`,
    r`ரத்த\S*\s*(?:நிக்கல|நிக்கலை|நிற்கவில்லை|நிக்கவே\s*இல்ல|நிற்கல)\S*`,
    r`ரத்தப்\s*போக்கு`,
    r`ரத்தம்\s*(?:வருது|வருகிறது|வந்துட்டே|கொட்டுது|போகுது|வடியுது)`,
    r`ரத்த\s*வாந்தி`,
    r`(?:வாந்தி|மலத்|மலம்|சிறுநீர|மோஷன|காயத்|காயம்|தையல)\S*\s*(?:இருந்து\s*)?(?:இ)?ரத்த(?!\s*(?:அழுத்த|பரிசோதனை|சர்க்கரை|டெஸ்ட்))`,
    r`கருப்ப\S*\s*மல`,
  ],
  fall: [
    r`(?<!बाल\s*)गिर\s*(?:गई|गया|गयी|पड़|पड|गए|गये)`,
    r`फिसल\s*(?:गई|गया|गयी|गए|कर|के)`,
    r`(?<!(?:बाहेर|कमी|उपयोगी|गरज)\s*)पड(?:ले|लो|ली|लं)(?![ऀ-ॿ])`,
    r`घसर(?:ून|ल)`,
    r`পড়ে\s*(?:গেছি|গেলাম|গিয়েছি|গেছে|গেছেন|গিয়েছে|গিয়েছিলাম)`,
    r`পিছলে`,
    r`আছাড়\s*খে`,
    r`ಬಿದ್ದ`,
    r`ಜಾರಿ\s*ಬಿ`,
    r`పడిపోయ`,
    r`(?:జారి|కింద)\s*పడ`,
    r`விழுந்த`,
    r`விழுந்து`,
    r`வழுக்கி`,
  ],
  confusion: [
    r`बहकी\s*बहकी`,
    r`(?:अजीब|बेतुकी)\s*(?:बातें|बात|हरकत)`,
    r`होश\s*में\s*नहीं`,
    r`(?:अचानक|एकदम)\s*(?:भ्रम|उलझन|कन्फ्यूज़|कन्फ्यूज)`,
    r`(?:हमें|मुझे|किसी\s*को|किसीको|घरवालों\s*को)\s*पहचान\s*नहीं`,
    r`गोंधळल्यासारख`,
    r`गोंधळून\s*(?:बोल|वाग)`,
    r`अचानक\s*गोंधळ`,
    r`असंबद्ध\s*बोल`,
    r`(?:आम्हाला|मला|कोणालाच|कोणाला|कुणाला)\s*ओळखत\s*नाही`,
    r`আবোল\s*তাবোল`,
    r`(?:উল্টোপাল্টা|ভুলভাল)\s*(?:কথা|বক)`,
    r`(?:হঠাৎ|হঠাত)\s*(?:বিভ্রান্ত|গুলিয়ে)`,
    r`(?:আমাদের|আমাকে|কাউকে|কাউকেই)\s*চিনতে\s*পার\S*\s*না`,
    r`ಗೊಂದಲ\S*\s*(?:ಮಾತನಾಡ|ಮಾತಾಡ|ವರ್ತ)`,
    r`(?:ಇದ್ದಕ್ಕಿದ್ದಂತೆ|ಇದ್ದಕ್ಕಿದ್ದ\s*ಹಾಗೆ)\s*ಗೊಂದಲ`,
    r`ಅಸಂಬದ್ಧ\S*\s*(?:ಮಾತ|ವರ್ತ)`,
    r`(?:ನಮ್ಮನ್ನು|ನನ್ನನ್ನು|ಯಾರನ್ನೂ|ಯಾರನ್ನು)\s*ಗುರುತು\s*(?:ಹಿಡಿಯ|ಸಿಗ)\S*`,
    r`గందరగోళంగా\s*(?:మాట్లాడ|ప్రవర్త)`,
    r`(?:అకస్మాత్తుగా|ఉన్నట్టుండి)\s*గందరగోళ`,
    r`అర్థం\s*లేకుండా\s*మాట్లాడ`,
    r`(?:మమ్మల్ని|నన్ను|ఎవరినీ|ఎవర్నీ)\s*గుర్తు\s*పట్ట\S*`,
    r`உளற`,
    r`குழம்பி\s*(?:பேச|நடந்து)`,
    r`(?:திடீர்னு|திடீரென்று|திடீரென)\s*குழம்பி`,
    r`புத்தி\s*தடுமா`,
    r`(?:எங்களை|என்னை|யாரையும்|யாரையுமே)\s*(?:அடையாளம்\s*)?(?:தெரியல|தெரியவில்லை|கண்டுபிடிக்க)\S*`,
  ],
  stroke: [
    r`लकवा`,
    r`फालिज`,
    r`(?:चेहरा|मुँह|मुंह|मुह)\s*(?:टेढ़ा|टेढा|तिरछा|लटक)`,
    r`एक\s*तरफ\S*\s*(?:कमज़ोरी|कमजोरी|सुन्न)`,
    r`(?:हाथ|बाजू|बांह)\s*नहीं\s*उठ\S*`,
    r`(?<!(?:से|को)\s*)बोल\s*नहीं\s*पा\S*`,
    r`(?:ज़ुबान|जुबान|आवाज़|आवाज)\s*(?:लड़खड़ा|लडखडा)`,
    r`स्ट्रोक`,
    r`अर्धांगवायू`,
    r`(?:चेहरा|तोंड)\s*वाकड`,
    r`एका\s*बाजू\S*\s*(?:अशक्त|बधिर)`,
    r`(?<!शी\s*)बोलता\s*येत\s*नाही\S*`,
    r`हात\s*उचलता\s*येत\s*नाही\S*`,
    r`স্ট্রোক`,
    r`পক্ষাঘাত`,
    r`মুখ\s*বেঁক`,
    r`এক\s*(?:দিক|পাশ)\S*\s*অবশ`,
    r`কথা\s*জড়ি`,
    r`(?<!(?:সাথে|সঙ্গে)\s*)কথা\s*বলতে\s*পার\S*\s*না`,
    r`হাত\s*তুলতে\s*পার\S*\s*না`,
    r`ಪಾರ್ಶ್ವವಾಯು`,
    r`ಲಕ್ವ`,
    r`(?:ಮುಖ|ಬಾಯಿ)\s*ಸೊಟ್ಟ`,
    r`ಒಂದು\s*ಕಡೆ\S*\s*(?:ಶಕ್ತಿ|ಜೋಮು|ಬಲ)`,
    r`ಮಾತು\s*ತೊದಲ`,
    r`(?<!(?:ಜೊತೆ|ಜೊತೆಗೆ|ಜೊತೆಯಲ್ಲಿ|ಹತ್ತಿರ)\s*)ಮಾತನಾಡಲು\s*ಆಗು\S*ಲ್ಲ`,
    r`ಕೈ\s*ಎತ್ತಲು\s*ಆಗು\S*ಲ್ಲ`,
    r`పక్షవాత`,
    r`(?:మూతి|ముఖం|మొహం)\s*వంక`,
    r`ఒక\s*వైపు\S*\s*(?:బలహీన|తిమ్మిర|చచ్చుబడ)`,
    r`మాట\s*ముద్ద`,
    r`(?<!తో\s*)మాట్లాడ(?:లేక|లేకపో|లేను|లేదు)\S*`,
    r`చెయ్యి\s*ఎత్త(?:లేక|లేదు|లేను)\S*`,
    r`பக்கவாத`,
    r`(?:வாய்|முகம்|முகமே)\s*(?:கோண|இழு|சாய)`,
    r`ஒரு\s*பக்க\S*\s*(?:பலவீன|மரத்|சோர்வ|இழு|செயலிழ)`,
    r`(?<!(?:கிட்ட|ட்ட|இடம்|கூட)\s*)பேச\s*(?:முடியல|முடியவில்லை|வரல)\S*`,
    r`(?:வார்த்தை|பேச்சு)\s*(?:குழற|தடுமா|வரல)\S*`,
    r`கை\s*(?:தூக்க|அசைக்க)\s*முடிய\S*`,
    r`ஸ்ட்ரோக்`,
  ],
  allergy: [
    r`(?:होंठ|होठ|चेहरा|चेहरे|गला|गले|जीभ)\S*\s*(?:पर\s*|में\s*)?(?:सूज|सुज)`,
    r`(?<!(?:गोली|गोलियां|गोलियाँ|दवा|दवाई|टैबलेट|कैप्सूल)\S*\s*)निगल\s*नहीं\s*पा\S*`,
    r`(?:पूरे|सारे)\s*(?:शरीर|बदन)\s*(?:पर|में)\s*(?:दाने|चकत्ते|लाल|खुजली)`,
    r`एलर्जी\s*(?:का\s*)?(?:रिएक्शन|हो\s*गई|हो\s*गयी|हो\s*गया)`,
    r`(?:ओठ|चेहरा|चेहऱ्या|घसा|जीभ)\S*\s*सुज`,
    r`(?<!(?:गोळी|गोळ्या|औषध)\S*\s*)गिळता\s*येत\s*नाही\S*`,
    r`(?:अ|ऍ|ॲ)लर्जी\s*(?:झाली|आली)`,
    r`(?:ঠোঁট|মুখ|গলা|জিভ)\S*\s*ফুল`,
    r`(?<!(?:ওষুধ|ট্যাবলেট|বড়ি)\S*\s*)গিলতে\s*পার\S*\s*না`,
    r`অ্যালার্জি\s*(?:হয়েছে|হচ্ছে|রিঅ্যাকশন)`,
    r`(?:ತುಟಿ|ಮುಖ|ಗಂಟಲು|ನಾಲಿಗೆ)\S*\s*(?:ಊದ|ಬಾವು|ಊತ)`,
    r`(?<!(?:ಮಾತ್ರೆ|ಔಷಧಿ|ಔಷಧ)\S*\s*)ನುಂಗಲು\s*ಆಗು\S*ಲ್ಲ`,
    r`ಅಲರ್ಜಿ\s*(?:ಆಗಿದೆ|ಆಯಿತು|ರಿಯಾಕ್ಷನ್)`,
    r`(?:పెదవు|పెదా|ముఖం|మొహం|గొంతు|నాలుక)\S*\s*(?:వాచ|ఉబ్బ|వాపు)`,
    r`(?<!(?:మాత్ర|టాబ్లెట్|మందు)\S*\s*)మింగ(?:లేక|లేను|లేకపో|డం\s*కష్ట)\S*`,
    r`అలర్జీ\s*(?:వచ్చింది|రియాక్షన్)`,
    r`(?:உதடு|முகம்|தொண்டை|நாக்கு)\S*\s*(?:வீங்க|வீக்க|வீங்கி)`,
    r`(?<!(?:மாத்திரை|மருந்து|டேப்லெட்)\S*\s*)விழுங்க\s*(?:முடிய\S*|கஷ்ட)`,
    r`அலர்ஜி\s*(?:ஆயிடுச்சு|ஆகிடுச்சு|ஆச்சு|வந்துடுச்சு|வந்திருக்கு|ரியாக்ஷன்)`,
    r`உடம்பு\s*(?:முழுக்க|முழுவதும்)\s*(?:தடிப்பு|அரிப்பு|சிவப்பு)`,
  ],
  self_harm: [
    r`आत्महत्या`,
    r`मर\s*जाना\s*चाह`,
    r`मरना\s*चाह`,
    r`जीना\s*नहीं\s*चाह`,
    r`(?:खुद|अपने\s*आप)\s*को\s*(?:मार|खत्म|ख़त्म|नुकसान)`,
    r`जान\s*दे\s*(?:दूँ|दूं|दूंगी|दूंगा|दूँगी|दूँगा)`,
    r`(?:ज़िंदगी|जिंदगी|जीवन)\s*(?:खत्म|ख़त्म)\s*कर`,
    r`मराव(?:ं|े)?स(?:ं|े)?\s*वाट`,
    r`जगायच(?:ं|े)?\s*नाही`,
    r`(?:स्वतःला|स्वतला)\s*(?:संपव|मार|इजा)`,
    r`जीव\s*द्याव`,
    r`আত্মহত্যা`,
    r`মরে\s*যেতে\s*(?:ইচ্ছ|চাই)`,
    r`বাঁচতে\s*চাই\s*না`,
    r`নিজেকে\s*(?:শেষ|মেরে|আঘাত)`,
    r`নিজের\s*ক্ষতি`,
    r`ಆತ್ಮಹತ್ಯೆ`,
    r`ಸಾಯ(?:ಬೇಕು|ಬೇಕೆನಿಸ|ಲು\s*ಇಷ್ಟ)`,
    r`ಬದುಕ(?:ಲು|ಬೇಕು)\S*\s*(?:ಇಷ್ಟವಿಲ್ಲ|ಇಷ್ಟ\s*ಇಲ್ಲ|ಅನಿಸುತ್ತಿಲ್ಲ)`,
    r`ನನ್ನನ್ನು\s*ನಾನೇ\s*(?:ಕೊಲ್ಲ|ಮುಗಿಸ)`,
    r`ఆత్మహత్య`,
    r`(?:చచ్చి|చని)పోవాల`,
    r`బ్రతకాలని\s*లేదు`,
    r`బతకాలని\s*లేదు`,
    r`(?:నన్ను\s*నేను|నాకు\s*నేను)\s*(?:చంపుకో|హాని)`,
    r`தற்கொலை`,
    r`சாக(?:ணும்|னும்|வேண்டும்|போற)`,
    r`செத்து\s*(?:ப்\s*)?போ(?:கணும்|கனும்|யிட)`,
    r`வாழ(?:வே)?\s*(?:பிடிக்கல|பிடிக்கவில்லை|விருப்பமில்லை|விருப்பம்\s*இல்லை|வேண்டாம்)`,
    r`என்னை\s*நானே\s*(?:கொல்ல|காயப்படுத்த)`,
    r`உயிர(?:ை)?\s*(?:விட|மாய்த்து)`,
  ],
};

/** A person the question may be about (for "confused", "talking nonsense"). */
const PERSON = r`(?:she|he|amma|appa|mother|father|mom|mum|dad|patient|grandma|grandmother|grandfather|granny|paati|patti|thatha|nani|dadi|nana|dada|aai|baba|maa|papa|wife|husband)`;

/**
 * Phrases in English letters: English, and the Indian languages typed in English letters. Each starts at a
 * word's start; it may end inside a word ("valikuthu", "mayakkama").
 */
const ROMAN: Record<Listed, string[]> = {
  chest_pain: [
    r`chest\s*(?:is\s*)?${INT.en}(?:pain|ache|hurt|tight|pressure|discomfort|heavy|heaviness)`,
    r`pain(?:ing|ful)?\s*in\s*(?:my\s*|the\s*|her\s*|his\s*)?(?:chest|heart)`,
    r`tight(?:ness)?\s*(?:in\s*)?(?:my\s*|the\s*|her\s*|his\s*)?chest`,
    r`heart\s*(?:pain|attack)`,
    r`angina`,
    r`(?:seene|sine|seena|sina|chhati|chati|chaati|dil)\s*(?:me|mein|main|mai|mei)?\s*${INT.hiR}(?:dard|dabav|dabaav|bharipan|jakdan)`,
    r`dil\s*ka\s*daura`,
    r`chh?aa?tit?\s*${INT.mrR}(?:dukh|vedana|kal)`,
    r`buke?\s*${INT.bnR}(?:byatha|batha|bytha|betha|chap)`,
    r`ede(?:yalli)?\s*${INT.knR}(?:novu|novvu|nov|bigi)`,
    r`(?:chathi|chaathi|chati|chhati|gunde)(?:\s*lo|llo)?\s*${INT.teR}(?:noppi|baruvu)`,
    r`gunde\s*potu`,
    r`(?:nen[jc]h?|maa?r(?:bu|pu))\w*?\s*${INT.taR}(?:vali|valli|adai|irukkam|baaram|kanam)`,
    r`maa?radaip?pu`,
  ],
  breathless: [
    r`(?:cant|can\s*not|cannot|unable\s*to|not\s*able\s*to|struggling\s*to|hard\s*to|difficult(?:y)?\s*(?:to\s*|in\s*)?|trouble\s*(?:in\s*)?|problem\s*(?:in\s*)?)\s*breath`,
    r`short(?:ness)?\s*of\s*breath`,
    r`breathless`,
    r`out\s*of\s*breath`,
    r`gasping`,
    r`breathing\s*(?:is\s*)?(?:problem|difficult|trouble|issue|hard|fast|heavy)`,
    r`sa+ns\s*(?:phool|fool|ruk|atak|chadh|chad|nahi\s*(?:le|aa)\w*)`,
    r`sa+ns\s*lene\s*(?:me|mein|main|mai)\s*${INT.hiR}(?:dikkat|takleef|taklif|pareshani|mushkil|problem)`,
    r`sa+ns\s*ki\s*(?:dikkat|takleef|taklif|problem|pareshani)`,
    r`dam\s*ghut`,
    r`shwas\w*\s*(?:gh\w*\s*)?(?:tras|kond|ghet[ae]\s*yet\s*nahi\w*)`,
    r`dam\s*lag(?:to|te|la|li|at)`,
    r`dhap\s*lag`,
    r`sh?w?a+sh?\s*(?:koshto|kosto|nite\s*(?:koshto|kosto|parchi\s*na|parchina))`,
    r`dom\s*bondho`,
    r`hapa(?:chhi|chi|cche|che)`,
    r`usir\w*\s*(?:tondare|katt|kashta|aag\w*|aad\w*\s*(?:aag|kasht)\w*)`,
    r`oo?piri\s*(?:aa?dat\w*\s*ledu|aa?datledu|teesuko\w*\s*(?:kashtam|lek\w*|ravat\w*))`,
    r`aa?yasam`,
    r`shwasa\w*\s*(?:kashtam|ibbandi)`,
    r`moo?ch\w*?\s*(?:vida\s*(?:mudiya\w*|kashtam|kastam|siramam)|thinar|thenar|vaang|vang|iraikk|adaikk|adaippu|mutt)`,
    r`moochadaip?pu`,
  ],
  fainting: [
    r`faint(?:ed|ing|s)?(?![a-z])`,
    r`pass(?:ed|es|ing)?\s*out`,
    r`black(?:ed)?\s*out`,
    r`unconscious`,
    r`lost\s*consciousness`,
    r`collapsed?(?![a-z])`,
    r`not\s*waking`,
    r`(?:wont|will\s*not|doesnt|does\s*not)\s*wake`,
    r`unresponsive`,
    r`seizure`,
    r`convulsion`,
    r`having\s*(?:a\s*)?fits?(?![a-z])`,
    r`be\s*?hosh(?!i\s*(?:ki|ka|ke)\s*(?:dawa|dawai|injection|sui))`,
    r`hosh\s*(?:nahi|kho)`,
    r`besudh`,
    r`chakkar\s*(?:aakar|aake|khakar|kha\s*ke)\s*gir`,
    r`beshuddh?`,
    r`shuddh\s*harap`,
    r`(?:bhoval|chakkar)\s*yeun\s*pad`,
    r`(?:oggan|ojnan|ogyan|agyan|ajnan)(?!\s*kor)`,
    r`gyan\s*hara`,
    r`(?:murcha|moorcha|murchha)`,
    r`matha\s*ghure\s*por`,
    r`prajne\s*(?:tapp|illa)`,
    r`(?:moorchhe|murche)`,
    r`tale\s*tirugi\s*bidd`,
    r`spruha\s*(?:tapp|kolpo|ledu)`,
    r`kallu\s*tirigi\s*pad`,
    r`mayang`,
    r`mayakk(?!a?\s*marun)`,
    r`suya\s*ninaivu\s*(?:illa|izh|thapp|pochu)\w*`,
    r`ninaivu\s*izhand`,
  ],
  bleeding: [
    r`heavy\s*bleed`,
    r`(?:is|am|are|started|keeps|keep)\s*bleeding`,
    r`blood\s*is\s*(?:coming|flowing|pouring|oozing)`,
    r`bleed(?:ing)?\s*(?:heavily|a\s*lot|lot|too\s*much|badly|wont\s*stop|will\s*not\s*stop|not\s*stopping|does\s*not\s*stop|doesnt\s*stop|non\s*stop|nonstop)`,
    r`bleeding\s*from\s*(?:the\s*|my\s*|her\s*|his\s*)?(?:wound|stitches|operation|surgery|scar|cut)`,
    r`(?:lot|lots|plenty)\s*of\s*blood(?!\s*(?:test|pressure|sugar|report|work|count))`,
    r`(?:vomit\w*|cough\w*|spit\w*|throw\w*\s*up)\s*(?:up\s*|out\s*)?blood`,
    r`blood\s*in\s*(?:my\s*|the\s*|her\s*|his\s*)?(?:vomit|stool|stools|urine|motion|motions|cough|spit|sputum)`,
    r`black\s*(?:stool|motion|poo)`,
    r`blood\s*(?:wont|will\s*not|not|is\s*not|isnt|does\s*not|doesnt)\s*stop`,
    r`(?:bahut|bohot|zyada|jyada|kaafi|kafi)\s*(?:khoon|khun)\s*(?:beh|bah|nikal|aa|ja|gir)`,
    r`(?:khoon|khun)\s*(?:beh\w*\s*)?(?:band\s*nahi|ruk\s*nahi|nahi\s*ruk)\w*`,
    r`(?:khoon|khun)\s*ki\s*ulti`,
    r`(?:khoon|khun)\s*(?:aa|nikal|beh|bah)\s*(?:raha|rahi|rahe)`,
    r`(?:ulti|khansi|peshab|tatti|taank\w*|ghaav|ghav)\s*(?:me|mein|se)\s*(?:bhi\s*)?(?:khoon|khun)`,
    r`(?:khup|jast)\s*(?:raktasrav|rakt\s*(?:jat|yet|vahat))`,
    r`rakt\w*\s*thambat\s*nahi\w*`,
    r`raktachi\s*ulti`,
    r`rakt\s*(?:yet|jat|vahat)\s*aahe`,
    r`(?:onek|prochur|khub)\s*rokto\s*(?:por|jacch|ber)`,
    r`rokto\s*(?:pora\s*)?(?:bondho\s*hochche\s*na|thamche\s*na)`,
    r`rokto\s*bomi`,
    r`rokto\s*(?:porche|berocche|jacche)`,
    r`(?:tumba|bahala|jasti)\s*rakta\s*(?:hog|bar|suri)`,
    r`raktha?\s*nilluttilla`,
    r`rakta\s*(?:baruttide|suriyuttide|hoguttide)`,
    r`raktha?\s*vaa?nti`,
    r`(?:chala|chaala|ekkuva)\s*raktam\s*(?:po|kar|vast|vach)`,
    r`raktam\s*(?:aagadam\s*ledu|aagatledu|agatledu|aagatam\s*ledu)`,
    r`raktapu\s*vaa?nti`,
    r`raktam\s*(?:vastondi|vastundi|karutondi|potondi)`,
    r`(?:niraiya|romba|adhigama)\s*i?ratha?m\s*(?:po|varu|kottu|vadi)`,
    r`i?ratha?m\s*(?:nikkala|nikkalai|nirkavillai|nikkavea?\s*illa)\w*`,
    r`i?ratha\s*vaa?nthi`,
    r`i?rathap\s*pokku`,
    r`i?ratha?m\s*(?:varuthu|varudhu|kottuthu|poguthu|vadiyuthu)`,
  ],
  fall: [
    r`fell(?![a-z])(?!\s*(?:asleep|sick|ill|behind|apart|short))`,
    r`fallen(?![a-z])(?!\s*(?:asleep|sick|ill))`,
    r`had\s*a\s*fall`,
    r`slipped\s*(?:and|in|on|down)`,
    r`tripped`,
    r`fall\s*down`,
    r`(?<!baal\s)gir\s*(?:gayi|gai|gaya|padi|pada|gaye|gyi|gya)`,
    r`(?:phisal|fisal)\s*(?:gayi|gai|gaya|gaye|kar|ke)`,
    r`(?<!(?:baher|kami)\s)(?:padle|padlo|padli)(?![a-z])`,
    r`ghasar(?:un|la|le|li)`,
    r`pore\s*(?:gechi|gelam|giyechi|geche|gechen)`,
    r`pichh?le\s*pore`,
    r`achhar\s*kh`,
    r`(?:bidde|biddu|biddidd|biddaru|biddalu)`,
    r`jaari\s*bid`,
    r`(?:padipoy|kinda\s*padd|jaari\s*padd)`,
    r`(?:vizhunth|vizhundh|vilundh|vilunth|vizhunden|vazhukki)`,
  ],
  confusion: [
    r`sudden(?:ly)?\s*(?:\w+\s*)?confus`,
    r`${PERSON}\s*(?:is|seems|looks|became|has\s*become|got|is\s*getting|getting|was)\s*(?:very\s*|so\s*|a\s*bit\s*|really\s*|suddenly\s*)?confused(?!\s*(?:about|with|by|regarding|on|over|between|which|whether|if|what|how|when|why))`,
    r`(?:has|having|with|showing)\s*(?:sudden\s*|some\s*|a\s*lot\s*of\s*)?confusion`,
    r`disorient`,
    r`${PERSON}\s*(?:is\s*)?(?:not\s*making\s*sense|talking\s*nonsense)`,
    r`talking\s*nonsense`,
    r`(?:doesnt|does\s*not|didnt|did\s*not|cant|cannot|not)\s*recogni[sz]\w*\s*(?:me|us|anyone|anybody|people|her\s*family|his\s*family|family)`,
    r`behaving\s*(?:strange|odd|weird)`,
    r`(?:behki|bahki)\s*(?:behki|bahki)`,
    r`(?:ajee?b|betuki)\s*(?:baa?te|harkat)`,
    r`hosh\s*(?:me|mein)\s*nahi`,
    r`(?:hume|hamein|humein|mujhe|kisi\s*ko|kisiko)\s*(?:pehchan|pahchan)\w*\s*nahi`,
    r`gondhal\w*\s*(?:bol|vag)`,
    r`achanak\s*gondhal`,
    r`(?:amhala|mala|konalach|konala|kunala)\s*olakhat\s*nahi`,
    r`abol\s*tabol`,
    r`(?:ultopalta|ulto\s*palta|bhulbhal)\s*(?:kotha|bok)`,
    r`(?:amader|amake|kauke)\s*chinte\s*par\w*\s*na`,
    r`gondala\w*\s*(?:mata|maata|vart)`,
    r`(?:nammannu|nannannu|yarannu)\s*gurutu`,
    r`gandaragola\w*\s*(?:matlad|maatlad|pravart)`,
    r`(?:mammalni|nannu|evarini)\s*gur?thu\s*patt`,
    r`(?:ularu|olaru|ularal|olarar)`,
    r`kuzhambi\s*pes`,
    r`(?:thideernu|thidirnu|thideerendru)\s*kuzhamb`,
    r`(?:engalai|ennai|yaaraiyum|yaraiyum)\s*(?:adaiyalam\s*)?(?:theriyala|theriyalai)`,
  ],
  stroke: [
    r`stroke(?![a-z])`,
    r`face\s*(?:is\s*)?(?:droop|crooked|twist|fallen|uneven)`,
    r`(?:mouth|lips?)\s*(?:is\s*|are\s*)?(?:twist|crooked|droop)`,
    r`one\s*side\s*(?:of\s*(?:my|the|her|his)\s*(?:body|face)\s*)?(?:is\s*)?(?:weak|numb|paraly|not\s*moving|droop)`,
    r`weak(?:ness)?\s*(?:on|in)\s*one\s*side`,
    r`(?:cant|cannot|unable\s*to|not\s*able\s*to)\s*(?:lift|move|raise)\s*(?:my\s*|her\s*|his\s*|the\s*)?(?:arm|hand)`,
    r`slurr`,
    r`(?:cant|cannot|unable\s*to|not\s*able\s*to)\s*(?:speak|talk)(?!\s*(?:to|with|about))`,
    r`paraly[sz]`,
    r`numb\w*\s*(?:on|in)\s*one\s*side`,
    r`(?:lakwa|lakva|faalij|falij)`,
    r`(?:chehra|muh|munh|mooh)\s*(?:tedha|terha|tircha|latak)`,
    r`ek\s*taraf\s*(?:kamzori|kamjori|sunn)`,
    r`(?:haath|hath|baju)\s*nahi\s*uth\w*`,
    r`(?<!(?:se|ko)\s)bol\s*nahi\s*pa\w*`,
    r`(?:zubaan|jubaan|zuban|juban|awaaz|awaz)\s*(?:ladkhada|ladkhara)`,
    r`ardhangvayu`,
    r`(?:chehra|tond)\s*vaa?ka?d`,
    r`(?<!shi\s)bolta\s*yet\s*nahi\w*`,
    r`pokkhaghat`,
    r`mukh\s*beke`,
    r`kotha\s*joriye`,
    r`(?<!(?:sathe|songe)\s)kotha\s*bolte\s*parch\w*\s*na`,
    r`(?:parshvavayu|parshwavayu)`,
    r`(?:mukha|baayi)\s*sotta`,
    r`maatu\s*todal`,
    r`(?:pakshava+tham|pakshavatam)`,
    r`(?:mooti|mukham|moham)\s*vankar`,
    r`maata\s*mudda`,
    r`(?<!tho\s)matladalek\w*`,
    r`pakkava+(?:th|d)am`,
    r`(?:vaai|vaay|mugam)\s*(?:konal|koni|izhu|saay)`,
    r`(?<!(?:kitta|kooda)\s)pesa\s*(?:mudiyala|mudiyalai|varala)\w*`,
    r`kai\s*(?:thookka|asaikka)\s*mudiya\w*`,
    r`vaarthai\s*(?:kuzhar|varala)\w*`,
  ],
  allergy: [
    r`allergic\s*reaction`,
    r`anaphyla`,
    r`(?:face|lips?|tongue|throat)\s*(?:is\s*|are\s*|has\s*|have\s*)?(?:swell|swollen|puffed|puffy)`,
    r`swell\w*\s*(?:of|in|on)\s*(?:my\s*|the\s*|her\s*|his\s*)?(?:face|lips?|tongue|throat)`,
    r`throat\s*(?:is\s*)?(?:closing|tight)`,
    r`(?:cant|cannot|unable\s*to)\s*swallow(?!\s*(?:(?:the|this|that|my|these|big|large)\s*)*(?:tablet|pill|capsule|medicine|it))`,
    r`(?:hives|rash)\s*all\s*over`,
    r`(?:honth|hont|hoth|chehra|chehre|gala|gale|jeebh|jibh)\w*\s*(?:par\s*|me\s*|mein\s*)?(?:sooj|suj)`,
    r`(?<!(?:goli|goliyan|dawa|dawai|tablet|capsule)\s)nigal\s*nahi\s*pa\w*`,
    r`allergy\s*(?:ho\s*gayi|ho\s*gai|ho\s*gaya|reaction|jhali|aayiduchu|aagiduchu|vandhuduchu|vanthuduchu)`,
    r`(?:oth|ghasa|jibh)\w*\s*suj`,
    r`(?<!(?:goli|golya|aushadh)\s)gilta\s*yet\s*nahi\w*`,
    r`(?:thot|mukh|gola|jibh)\w*\s*(?:phul|fule)`,
    r`(?<!(?:oshudh|tablet)\s)gilte\s*parch\w*\s*na`,
    r`(?:tuti|mukha|gantalu|naalige)\w*\s*(?:oodi|ood|baavu|oota)`,
    r`(?<!(?:maatre|mathre|aushadhi)\s)nungalu\s*aag\w*`,
    r`(?:pedavulu|pedavi|mukham|moham|gonthu|naaluka)\w*\s*(?:vaachi|vaach|ubbi|vaapu)`,
    r`(?<!(?:tablet|tablets|maatra|mathra|mandu)\s)mingalek\w*`,
    r`(?:udhadu|udadu|udhad|mugam|thondai|naakku)\w*\s*(?:veeng|veekk|veekam)`,
    r`(?<!(?:maathirai|mathirai|marundhu|marunthu|tablet)\w*\s)vizhunga\s*mudiya\w*`,
  ],
  self_harm: [
    r`kill(?:ing)?\s*my\s*self`,
    r`(?:want|wanna|going)\s*(?:to\s*)?die(?![a-z])`,
    r`end\s*(?:my|this)\s*life`,
    r`end\s*it\s*all`,
    r`suicid`,
    r`(?:hurt|harm|cut)(?:ing)?\s*my\s*self`,
    r`no\s*reason\s*to\s*live`,
    r`(?:dont|do\s*not)\s*want\s*to\s*(?:live|be\s*alive)`,
    r`better\s*off\s*dead`,
    r`take\s*my\s*(?:own\s*)?life`,
    r`wish\s*i\s*(?:was|were)\s*dead`,
    r`(?:aa?tmahatya|khudkushi)`,
    r`mar\s*jana\s*chah`,
    r`marna\s*chah`,
    r`(?:jeena|jina)\s*nahi\s*chah`,
    r`(?:khud|apne\s*aap)\s*ko\s*(?:maar|mar|khatam|khatm)`,
    r`jaan\s*de\s*(?:dun|doon|dungi|dunga)`,
    r`(?:zindagi|jindagi)\s*(?:khatam|khatm)\s*kar`,
    r`maravasa\s*(?:vat|wat)`,
    r`jagaycha\s*nahi`,
    r`swatahla\s*sampav`,
    r`(?:atmohotta|attohotta|atmahotya)`,
    r`more\s*jete\s*(?:ichh?e|chai)`,
    r`ba(?:n)?chte\s*chai\s*na`,
    r`nijeke\s*shesh`,
    r`aa?tmahatye`,
    r`saayabeku`,
    r`badukalu\s*ishta\s*illa`,
    r`(?:chachi|chani)povaal`,
    r`b(?:r)?athakalani\s*ledu`,
    r`(?:tharkolai|tharkola|tarkolai)`,
    r`(?:saa?ga?num|saaga\s*poren)`,
    r`set?thu\s*poganum`,
    r`vaazha\s*(?:pidikkala|virupamillai)`,
    r`ennai\s*naane\s*kolla`,
  ],
};

/** A calf or leg that is swollen: an emergency only together with breathlessness (`clot_signs`). */
const LEG_SWELLING = [
  r`(?:swollen|swelling\s*(?:in|of)\s*(?:my\s*|the\s*|her\s*|his\s*)?)\s*(?:calf|leg|legs|calves)`,
  r`(?:calf|leg|legs|calves)\s*(?:is\s*|are\s*)?(?:swollen|swelling|swelled|puffed)`,
  r`(?:पैर|पिंडली|टांग)\S*\s*(?:में\s*)?(?:सूज|सुज)`,
  r`(?:pair|pindli|taang)\w*\s*(?:me\s*|mein\s*)?(?:sooj|suj)`,
  r`(?:पाय|पोटरी)\S*\s*सुज`,
  r`(?:pay|potari)\w*\s*suj`,
  r`(?:পা|পায়ের\s*ডিম)\S*\s*ফুল`,
  r`pa\s*(?:phule|fule)`,
  r`(?:ಕಾಲು|ಮೀನಖಂಡ)\S*\s*(?:ಊದ|ಊತ|ಬಾವು)`,
  r`kaa?lu\s*(?:oodi|oota|baavu)`,
  r`(?:కాలు|కాళ్ళు|పిక్క)\S*\s*(?:వాపు|వాచ|ఉబ్బ)`,
  r`kaa?(?:lu|llu)\s*(?:vaapu|vaachi|ubbi)`,
  r`(?:கால்|கெண்டைக்கால்)\S*\s*(?:வீக்க|வீங்க)`,
  r`(?:kaal|kendaikaal)\w*\s*(?:veekk|veeng|veekam)`,
];

/**
 * A phrase that already says "cannot" or "not stopping" is never negated by what follows: "மூச்சு விட
 * முடிய" + "ல" is "I can't breathe", not "no breathlessness".
 */
const FIXED = new RegExp(
  [
    "नहीं|नही|नाही|না|নেই|ಲ್ಲ|ಆಗ|లేదు|లేక|లేను|లేవు|రావట|இல்ல|முடிய|மாட்ட|நிக்க|நிற்க|வரல|தெரிய",
    r`(?<![a-z])(?:cant|cannot|unable|not|wont|nahi|nahin|nhi|na)(?![a-z])`,
    "illa|ledu|levu|mudiya|nikkal|nirka|varala|theriya",
  ]
    .join("|")
    .normalize("NFKC"),
  "u",
);

/** Words that negate a phrase just before it (English). */
const EN_NEGATED_BEFORE = new RegExp(
  r`(?:^|\s)(?:no|not|without|never|no\s*more|no\s*longer\s*have|(?:dont|do\s*not|doesnt|does\s*not|didnt|did\s*not)\s*(?:have|feel|get)|didnt|did\s*not|(?:havent|have\s*not|hasnt|has\s*not)(?:\s*had)?|never\s*had)\s+(?:any\s+|a\s+|the\s+)?$`,
);
/** After an English negated phrase: nothing more in the clause, or a word such as "now". */
const EN_CLAUSE_END = new RegExp(
  r`^\S*\s*(?:(?:now|today|anymore|any\s*more|at\s*all)\s*)?(?:$|\||(?:and|but|or|so)(?:\s|$))`,
);

const NEGATORS = [
  "नहीं",
  "नही",
  "nahin",
  "nahi",
  "nhi",
  "nai",
  "नाहीये",
  "नाहीय",
  "नाही",
  "nahiye",
  "নেই",
  "নাই",
  "nei",
  "ಇಲ್ಲ",
  "ಆಗುತ್ತಿಲ್ಲ",
  "ಆಗ್ತಿಲ್ಲ",
  "ಆಗಿಲ್ಲ",
  "illa",
  "లేదు",
  "లేవు",
  "రావట్లేదు",
  r`రావడం\s*లేదు`,
  "ledu",
  "levu",
  "இல்லைங்க",
  "இல்லீங்க",
  "இல்லை",
  "இல்ல",
  "வரல",
  "வரவில்லை",
  "ஆகல",
  "illai",
].join("|");
/** Hindi and Hinglish: what may follow "nahi" ("nahi hai", "nahi ho raha"). */
const NEG_TAIL = [
  "है",
  "हैं",
  "था",
  "थी",
  r`हो\s*(?:रहा|रही|रहे)(?:\s*है)?`,
  r`होता(?:\s*है)?`,
  r`होती(?:\s*है)?`,
  "हुआ",
  "हुई",
  "hai",
  "he",
  "h",
  "tha",
  "thi",
  r`ho\s*(?:raha|rahi|rahe)(?:\s*hai)?`,
  r`hota(?:\s*hai)?`,
  r`hoti(?:\s*hai)?`,
  "hua",
  "hui",
].join("|");
/** Bengali and Marathi say the verb, then "not": "ব্যথা করছে না", "त्रास होत नाही". */
const VERB_THEN_NOT = r`(?:হচ্ছে|করছে|হয়|লাগছে|hochche|korche|hoy|lagche)\s+(?:না|na)|(?:होत|hot)\s+(?:नाही|nahi)`;
const FILLERS = [
  "to",
  "toh",
  "तो",
  "ab",
  "अब",
  "bilkul",
  "बिल्कुल",
  "बिलकुल",
  "आता",
  "ata",
  "এখন",
  "ekhon",
  "ಈಗ",
  "ega",
  "eega",
  "ఇప్పుడు",
  "ippudu",
  "இப்போ",
  "இப்ப",
  "இப்போது",
  "ippo",
  "ippa",
].join("|");
const CONJUNCTIONS = [
  "and",
  "but",
  "aur",
  "और",
  "lekin",
  "लेकिन",
  "par",
  "पर",
  "magar",
  "मगर",
  "पण",
  "pan",
  "आणि",
  "ani",
  "কিন্তু",
  "kintu",
  "এবং",
  "ebong",
  "ಆದರೆ",
  "aadare",
  "ಮತ್ತು",
  "mattu",
  "కానీ",
  "kaani",
  "మరియు",
  "mariyu",
  "ஆனா",
  "ஆனால்",
  "aana",
  "aanaa",
  "மற்றும்",
].join("|");

/** After a phrase in an Indian language: the rest of its word, a filler, a "not" that ends the clause. */
const NEGATED_AFTER = new RegExp(
  r`^\S*\s*(?:(?:${FILLERS})\s+)?(?:(?:${NEGATORS})(?:\s+(?:${NEG_TAIL}))?|${VERB_THEN_NOT})\s*(?:$|\||(?:${CONJUNCTIONS})(?:\s|$))`.normalize(
    "NFKC",
  ),
  "u",
);
/** "Not" joined to the verb: வலிக்கல, வலிக்கவில்லை, valikkala (Tamil); ನೋವಿಲ್ಲ, ನೋವಾಗುತ್ತಿಲ್ಲ (Kannada). */
const FUSED_NOT = new RegExp(
  [
    r`^(?:க்க|க)?(?:வில்லை|வில்ல|லை|ல)(?:\s|$|\|)`,
    r`^\S*?(?:ಿಲ್ಲ|ಇಲ್ಲ)(?:\s|$|\|)`,
    r`^(?:kk?)?(?:a?villai|alai|ala|ale)(?:\s|$|\|)`,
  ]
    .join("|")
    .normalize("NFKC"),
  "u",
);

/** One spelling for the same words: NFKC, no invisible joiners, lower case, clauses split by " | ". */
export function normalizeForRules(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[.,!?;:।॥|()"“”[\]{}—–]+/g, " | ")
    .replace(/[-_/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Rule = { kind: Listed; re: RegExp };

const compile = (src: string, roman: boolean): RegExp =>
  new RegExp(roman ? `(?<![a-z])(?:${src})` : src.normalize("NFKC"), "gu");

const RULES: Rule[] = (Object.keys(NATIVE) as Listed[]).flatMap((kind) => [
  ...NATIVE[kind].map((src) => ({ kind, re: compile(src, false) })),
  ...ROMAN[kind].map((src) => ({ kind, re: compile(src, true) })),
]);

const LEG_RULES: RegExp[] = LEG_SWELLING.map((src) => compile(src, /^[\x00-\x7F]*$/.test(src)));

function negated(t: string, start: number, end: number, kind: Listed): boolean {
  if (kind === "self_harm") return false;
  if (FIXED.test(t.slice(start, end))) return false;
  const after = t.slice(end);
  const before = t.slice(0, start);
  const clause = before.slice(before.lastIndexOf("|") + 1);
  if (EN_NEGATED_BEFORE.test(clause) && EN_CLAUSE_END.test(after)) return true;
  return NEGATED_AFTER.test(after) || FUSED_NOT.test(after);
}

/** Every phrase found, with whether it was negated (for tests). */
export function emergencyHits(text: string): { kind: Listed; phrase: string; negated: boolean }[] {
  const t = normalizeForRules(text);
  if (!t) return [];
  const hits: { kind: Listed; phrase: string; negated: boolean }[] = [];
  for (const { kind, re } of RULES)
    for (const m of t.matchAll(re))
      hits.push({ kind, phrase: m[0], negated: negated(t, m.index, m.index + m[0].length, kind) });
  return hits;
}

/**
 * The emergency in a question, or null. Run it on her own words first; it may run again on an English
 * version of them (cloud speech or translation), which can only add an emergency, never remove one.
 */
export function detectEmergency(text: string): EmergencyMatch | null {
  const found = new Set<EmergencyKind>(emergencyHits(text).flatMap((h) => (h.negated ? [] : [h.kind])));
  if (found.has("breathless")) {
    const t = normalizeForRules(text);
    if (LEG_RULES.some((re) => t.search(re) >= 0)) found.add("clot_signs");
  }
  if (!found.size) return null;
  const kinds = PRIORITY.filter((k) => found.has(k));
  return { kind: kinds[0]!, kinds };
}
