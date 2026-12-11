import { normalizeForRules, phraseRe } from "./phrases.ts";
import type { DrugClassId } from "./drug-classes-data.ts";

/**
 * Health topics she may ask about in general (CH-12.R5): the ten saved MedlinePlus topics
 * (`server/patient/data/medlineplus.json`, ids as in `platform-data/p2/topics.json`), the words that name
 * each in 7 languages, and the English term the live search sends to MedlinePlus (only this term leaves
 * the server, never her words).
 */

export const TOPIC_IDS = [
  "dvt",
  "knee-replacement",
  "a1c",
  "blood-thinners",
  "pain-relievers",
  "type2-diabetes",
  "high-blood-pressure",
  "gastritis",
  "osteoarthritis",
  "physical-therapy",
] as const;
export type TopicId = (typeof TOPIC_IDS)[number];

/** The English search term for each topic. */
export const TOPIC_TERMS: Record<TopicId, string> = {
  dvt: "deep vein thrombosis",
  "knee-replacement": "knee replacement",
  a1c: "A1C",
  "blood-thinners": "blood thinners",
  "pain-relievers": "pain relievers",
  "type2-diabetes": "type 2 diabetes",
  "high-blood-pressure": "high blood pressure",
  gastritis: "gastritis",
  osteoarthritis: "osteoarthritis",
  "physical-therapy": "rehabilitation",
};

const r = String.raw;

const WORDS: Record<TopicId, { roman: string[]; native: string[] }> = {
  dvt: {
    roman: [
      "dvt",
      r`deep\s*vein`,
      r`(?:venous\s*)?thrombosis`,
      r`blood\s*clots?(?!\s*(?:tablet|medicine|pill|injection))`,
      r`clots?\s*in\s*(?:the\s*|my\s*)?(?:leg|vein|calf)`,
    ],
    native: [
      "डीवीटी",
      r`(?:खून|रक्त)\s*(?:का|के)\s*थक्क(?!\S*\s*(?:की|के)\s*(?:दवा|गोली))`,
      "டிவிடி",
      r`ரத்த\s*உறைவு`,
      r`ரத்தக்\s*கட்டி`,
      "డీవీటీ",
      r`రక్తం\s*గడ్డకట్టడం`,
      r`రక్తపు\s*గడ్డ`,
      "ಡಿವಿಟಿ",
      r`ರಕ್ತ\s*ಹೆಪ್ಪುಗಟ್ಟುವಿಕೆ`,
      "ডিভিটি",
      r`রক্ত\s*জমাট\s*বাঁধা`,
      "डीव्हीटी",
      r`रक्ताची\s*गुठळी`,
    ],
  },
  "knee-replacement": {
    roman: [
      r`knee\s*replacement`,
      "tkr",
      r`total\s*knee`,
      r`knee\s*(?:operation|surgery|implant|arthroplasty)`,
      r`artificial\s*knee`,
    ],
    native: [
      r`घुटन\S*\s*(?:का\s*)?(?:बदल|प्रत्यारोपण|ऑपरेशन)`,
      r`முழங்கால்\s*(?:மாற்று|அறுவை|ஆபரேஷன்)`,
      r`మోకాలు?\s*(?:మార్పిడి|ఆపరేషన్|శస్త్రచికిత్స)`,
      r`ಮೊಣಕಾಲು?\s*(?:ಬದಲಾವಣೆ|ಶಸ್ತ್ರಚಿಕಿತ್ಸೆ|ಆಪರೇಷನ್)`,
      r`হাঁটু\S*\s*(?:প্রতিস্থাপন|অপারেশন)`,
      r`गुडघ\S*\s*(?:बदल|प्रत्यारोपण|ऑपरेशन|शस्त्रक्रिया)`,
    ],
  },
  a1c: {
    roman: [
      r`hb\s*a1c`,
      "a1c",
      r`glyc(?:at|osyl)ated`,
      r`sugar\s*test`,
      r`3\s*months?\s*sugar`,
      r`average\s*(?:blood\s*)?sugar`,
    ],
    native: [
      r`शुगर\s*(?:की\s*)?(?:जांच|जाँच|टेस्ट)`,
      r`சர்க்கரை\s*(?:பரிசோதனை|டெஸ்ட்)`,
      r`షుగర్\s*(?:టెస్ట్|పరీక్ష)`,
      r`ಶುಗರ್\s*(?:ಟೆಸ್ಟ್|ಪರೀಕ್ಷೆ)`,
      r`সুগার\s*(?:টেস্ট|পরীক্ষা)`,
      r`शुगर\s*(?:टेस्ट|चाचणी)`,
    ],
  },
  "blood-thinners": {
    roman: [r`blood\s*thinn\w*`, r`anti\s*coagulants?`, r`anti\s*platelets?`],
    native: [
      r`(?:खून|रक्त)\s*(?:को\s*)?पतला`,
      r`रक्त\s*पातळ`,
      r`রক্ত\s*পাতলা`,
      r`ರಕ್ತ\s*ತೆಳು`,
      r`రక్త(?:ం)?\s*పలుచ`,
      r`ரத்த(?:ம்|த்தை)?\s*(?:மெலி|மெல்லி|நீர்த்|உறைதல்\s*மாத்திரை)`,
    ],
  },
  "pain-relievers": {
    roman: [
      r`pain\s*(?:reliev\w*|killers?|medicines?)`,
      r`painkillers?`,
      "nsaids?",
      r`analgesics?`,
      r`opioids?`,
    ],
    native: [r`दर्द\s*निवारक`, r`வலி\s*நிவாரண`, r`నొప్పి\s*నివారణ`, r`ನೋವು\s*ನಿವಾರಕ`, r`ব্যথানাশক`, r`वेदनाशामक`],
  },
  "type2-diabetes": {
    roman: [
      r`diabet\w*`,
      r`sugar\s*(?:problem|disease|patient|level|levels)`,
      r`blood\s*(?:sugar|glucose)`,
      r`high\s*sugar`,
      "t2dm",
    ],
    native: [
      "मधुमेह",
      "डायबिटीज़",
      "डायबिटीज",
      r`शुगर\s*की\s*बीमारी`,
      r`சர்க்கரை\s*(?:நோய்|வியாதி|அளவு)`,
      "நீரிழிவு",
      "டயாபடீஸ்",
      r`షుగర్\s*వ్యాధి`,
      "మధుమేహ",
      r`చక్కెర\s*వ్యాధి`,
      "ಮಧುಮೇಹ",
      r`ಸಕ್ಕರೆ\s*ಕಾಯಿಲೆ`,
      "ডায়াবেটিস",
      "মধুমেহ",
      "डायबिटीस",
    ],
  },
  "high-blood-pressure": {
    roman: [r`hypertension`, r`high\s*(?:bp|blood\s*pressure)`, r`blood\s*pressure`, r`bp(?![a-z])`, "htn"],
    native: [
      r`उच्च\s*रक्त(?:चाप|दाब)`,
      r`हाई\s*बीपी`,
      r`ब्लड\s*प्रेशर`,
      "रक्तचाप",
      "रक्तदाब",
      r`ரத்த\s*அழுத்த`,
      "பிபி",
      "రక్తపోటు",
      "బీపీ",
      "ರಕ್ತದೊತ್ತಡ",
      "ಬಿಪಿ",
      "রক্তচাপ",
      "বিপি",
      "बीपी",
    ],
  },
  gastritis: {
    roman: [
      "gastritis",
      "acidity",
      r`gas\s*problem`,
      "heartburn",
      "indigestion",
      r`stomach\s*(?:ulcer|pain|burning|problem|upset|inflammation)`,
      r`ulcers?`,
    ],
    native: [
      "गैस्ट्राइटिस",
      "एसिडिटी",
      r`पेट\s*में\s*जलन`,
      "अपच",
      "அசிடிட்டி",
      r`வயிற்றுப்\s*புண்`,
      r`வயிற்று\s*எரிச்சல்`,
      "நெஞ்செரிச்சல்",
      "ఎసిడిటీ",
      r`కడుపులో\s*మంట`,
      "గ్యాస్ట్రైటిస్",
      "ಆಸಿಡಿಟಿ",
      r`ಹೊಟ್ಟೆ\s*ಉರಿ`,
      "ಗ್ಯಾಸ್ಟ್ರೈಟಿಸ್",
      "অম্বল",
      "গ্যাস্ট্রাইটিস",
      "অ্যাসিডিটি",
      "अॅसिडिटी",
      "ॲसिडिटी",
      "गॅस्ट्रायटिस",
    ],
  },
  osteoarthritis: {
    roman: [
      r`osteo\s*arthritis`,
      r`arthritis`,
      r`joint\s*pain`,
      r`knee\s*pain`,
      "cartilage",
      r`knee\s*gap`,
      r`wear\s*and\s*tear`,
    ],
    native: [
      "गठिया",
      r`जोड़ों\s*(?:का|में)\s*दर्द`,
      r`மூட்டு\s*(?:தேய்மானம்|வலி|வாதம்)`,
      "ஆர்த்ரைட்டிஸ்",
      "ఆర్థరైటిస్",
      r`కీళ్ల\s*నొప్పి`,
      "ಸಂಧಿವಾತ",
      r`ಕೀಲು\s*ನೋವು`,
      r`বাত(?![ঀ-৿])`,
      "অস্টিওআর্থ্রাইটিস",
      "संधिवात",
      "सांधेदुखी",
    ],
  },
  "physical-therapy": {
    roman: [r`physio\w*`, r`physical\s*therapy`, r`rehab\w*`, r`exercises?\s*after`, r`walking\s*again`],
    native: [
      "फिजियो",
      "फ़िज़ियो",
      "फिजिओ",
      "व्यायाम",
      "பிசியோ",
      "உடற்பயிற்சி",
      "ఫిజియో",
      "వ్యాయామం",
      "ಫಿಸಿಯೋ",
      "ವ್ಯಾಯಾಮ",
      "ফিজিও",
      "ব্যায়াম",
    ],
  },
};

const RULES = TOPIC_IDS.map((id) => ({ id, re: phraseRe(WORDS[id].roman, WORDS[id].native) }));

/** The first saved topic a question names, most specific first, or null. */
export function topicIn(text: string): TopicId | null {
  const t = normalizeForRules(text);
  if (!t) return null;
  return RULES.find((x) => x.re.test(t))?.id ?? null;
}

/** The topic for a class of medicine she asked about in general ("what is a blood thinner?"). */
export function topicForClass(id: DrugClassId): TopicId | null {
  return id === "blood_thinner" ? "blood-thinners" : id === "pain" ? "pain-relievers" : null;
}

/** A topic id from an English term (the LLM's or a saved topic's), or null. */
export function topicFromTerm(term: string): TopicId | null {
  const lower = term.toLowerCase().trim();
  const exact = TOPIC_IDS.find((id) => TOPIC_TERMS[id].toLowerCase() === lower || id === lower);
  return exact ?? topicIn(term);
}
