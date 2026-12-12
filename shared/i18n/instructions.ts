import type { LangCode } from "../schemas/api.ts";
import type { ConsultationNote, DurationUnit, FollowUp, RxItem } from "../schemas/note.ts";
import { rxDisplayName } from "../clinical/readback.ts";

type Words = {
  hello: (name: string) => string;
  morning: string;
  afternoon: string;
  night: string;
  and: string;
  after_food: string;
  before_food: string;
  with_food: string;
  empty_stomach: string;
  bedtime: string;
  when_needed: string;
  once_now: string;
  days: string;
  weeks: string;
  months: string;
  forDuration: (n: number, unit: string) => string;
  /** The full stop that ends a medicine's line: "।" in Hindi and Bengali (BUG-120). */
  stop: string;
  tablet: string;
  capsule: string;
  comeBack: (n: number, unit: string) => string;
  earlierIf: string;
  closing: (doctor: string) => string;
  times: (n: number) => string;
  /** The unit for a count of one where it is not the plural: "1 மாதம்", not "1 மாதங்கள்" (BUG-123). */
  one?: Record<DurationUnit, string>;
  /** The doctor's own words, quoted, where there is no translation of them (BUG-143). English: as written. */
  asSaid: (text: string) => string;
  /** A next visit given only as the doctor's condition, quoted: "Come back after the orthopaedic opinion." */
  comeBackWhen: (condition: string) => string;
  /** The tests the doctor ordered, by name (BUG-144). */
  tests: (names: string) => string;
  /** Where the doctor referred her (BUG-144). */
  referral: (to: string) => string;
};

/** English unit words are plural: "for 1 day", not "for 1 days" (BUG-116). */
const enAmount = (n: number, unit: string) => `${n} ${n === 1 ? unit.replace(/s$/, "") : unit}`;

export const WORDS: Record<LangCode, Words> = {
  "hi-IN": {
    hello: (n) => `नमस्ते ${n} जी।`,
    morning: "सुबह",
    afternoon: "दोपहर",
    night: "रात",
    and: "और",
    after_food: "खाने के बाद",
    before_food: "खाने से पहले",
    with_food: "खाने के साथ",
    empty_stomach: "खाली पेट",
    bedtime: "रात को सोते समय",
    when_needed: "ज़रूरत होने पर",
    once_now: "अभी एक बार",
    days: "दिन",
    weeks: "हफ़्ते",
    months: "महीने",
    forDuration: (n, u) => `${n} ${u} तक`,
    stop: "।",
    tablet: "गोली",
    capsule: "कैप्सूल",
    comeBack: (n, u) => `${n} ${u} बाद फिर से दिखाने आएँ।`,
    earlierIf: "तकलीफ़ बढ़े तो पहले आएँ।",
    closing: (d) => `— ${d}। कोई शक हो तो फार्मासिस्ट या डॉक्टर से पूछें।`,
    times: (n) => `दिन में ${n} बार`,
    asSaid: (t) => `डॉक्टर ने कहा: “${t}”`,
    comeBackWhen: (c) => `फिर से दिखाने आएँ — डॉक्टर ने कहा: “${c}”।`,
    tests: (n) => `करवाने वाली जाँचें: ${n}।`,
    referral: (to) => `डॉक्टर ने आपको यहाँ भेजा है: ${to}।`,
  },
  "kn-IN": {
    hello: (n) => `ನಮಸ್ಕಾರ ${n}.`,
    morning: "ಬೆಳಿಗ್ಗೆ",
    afternoon: "ಮಧ್ಯಾಹ್ನ",
    night: "ರಾತ್ರಿ",
    and: "ಮತ್ತು",
    after_food: "ಊಟದ ನಂತರ",
    before_food: "ಊಟದ ಮೊದಲು",
    with_food: "ಊಟದ ಜೊತೆ",
    empty_stomach: "ಖಾಲಿ ಹೊಟ್ಟೆಯಲ್ಲಿ",
    bedtime: "ರಾತ್ರಿ ಮಲಗುವ ಮುನ್ನ",
    when_needed: "ಅಗತ್ಯವಿದ್ದಾಗ",
    once_now: "ಈಗ ಒಮ್ಮೆ",
    days: "ದಿನ",
    weeks: "ವಾರ",
    months: "ತಿಂಗಳು",
    forDuration: (n, u) => `${n} ${u}`,
    stop: ".",
    tablet: "ಮಾತ್ರೆ",
    capsule: "ಕ್ಯಾಪ್ಸೂಲ್",
    comeBack: (n, u) => `${n} ${u} ನಂತರ ಮತ್ತೆ ತೋರಿಸಲು ಬನ್ನಿ.`,
    earlierIf: "ತೊಂದರೆ ಹೆಚ್ಚಾದರೆ ಮೊದಲೇ ಬನ್ನಿ.",
    closing: (d) => `— ${d}. ಸಂದೇಹವಿದ್ದರೆ ಫಾರ್ಮಸಿಸ್ಟ್ ಅಥವಾ ವೈದ್ಯರನ್ನು ಕೇಳಿ.`,
    times: (n) => `ದಿನಕ್ಕೆ ${n} ಬಾರಿ`,
    asSaid: (t) => `ವೈದ್ಯರು ಹೇಳಿದ್ದು: “${t}”`,
    comeBackWhen: (c) => `ಮತ್ತೆ ತೋರಿಸಲು ಬನ್ನಿ — ವೈದ್ಯರು ಹೇಳಿದ್ದು: “${c}”.`,
    tests: (n) => `ಮಾಡಿಸಬೇಕಾದ ಪರೀಕ್ಷೆಗಳು: ${n}.`,
    referral: (to) => `ವೈದ್ಯರು ನಿಮ್ಮನ್ನು ಇಲ್ಲಿಗೆ ಕಳುಹಿಸಿದ್ದಾರೆ: ${to}.`,
  },
  "ta-IN": {
    hello: (n) => `வணக்கம் ${n}.`,
    morning: "காலை",
    afternoon: "மதியம்",
    night: "இரவு",
    and: "மற்றும்",
    after_food: "சாப்பிட்ட பிறகு",
    before_food: "சாப்பிடுவதற்கு முன்",
    with_food: "சாப்பாட்டுடன்",
    empty_stomach: "வெறும் வயிற்றில்",
    bedtime: "இரவு தூங்கும் முன்",
    when_needed: "தேவைப்படும்போது",
    once_now: "இப்போது ஒரு முறை",
    days: "நாட்கள்",
    weeks: "வாரங்கள்",
    months: "மாதங்கள்",
    forDuration: (n, u) => `${n} ${u}`,
    stop: ".",
    tablet: "மாத்திரை",
    capsule: "கேப்சூல்",
    comeBack: (n, u) => `${n} ${u} கழித்து மீண்டும் காட்ட வாருங்கள்.`,
    earlierIf: "தொந்தரவு அதிகமானால் முன்னதாகவே வாருங்கள்.",
    closing: (d) => `— ${d}. சந்தேகம் இருந்தால் மருந்தாளர் அல்லது மருத்துவரிடம் கேளுங்கள்.`,
    times: (n) => `ஒரு நாளைக்கு ${n} முறை`,
    one: { days: "நாள்", weeks: "வாரம்", months: "மாதம்" },
    asSaid: (t) => `மருத்துவர் சொன்னது: “${t}”`,
    comeBackWhen: (c) => `மீண்டும் காட்ட வாருங்கள் — மருத்துவர் சொன்னது: “${c}”.`,
    tests: (n) => `செய்ய வேண்டிய பரிசோதனைகள்: ${n}.`,
    referral: (to) => `மருத்துவர் உங்களை இங்கே அனுப்பியுள்ளார்: ${to}.`,
  },
  "te-IN": {
    hello: (n) => `నమస్కారం ${n}.`,
    morning: "ఉదయం",
    afternoon: "మధ్యాహ్నం",
    night: "రాత్రి",
    and: "మరియు",
    after_food: "భోజనం తర్వాత",
    before_food: "భోజనానికి ముందు",
    with_food: "భోజనంతో",
    empty_stomach: "ఖాళీ కడుపుతో",
    bedtime: "రాత్రి పడుకునే ముందు",
    when_needed: "అవసరమైనప్పుడు",
    once_now: "ఇప్పుడు ఒకసారి",
    days: "రోజులు",
    weeks: "వారాలు",
    months: "నెలలు",
    forDuration: (n, u) => `${n} ${u}`,
    stop: ".",
    tablet: "మాత్ర",
    capsule: "క్యాప్సూల్",
    comeBack: (n, u) => `${n} ${u} తర్వాత మళ్ళీ చూపించుకోవడానికి రండి.`,
    earlierIf: "ఇబ్బంది పెరిగితే ముందే రండి.",
    closing: (d) => `— ${d}. సందేహం ఉంటే ఫార్మసిస్ట్ లేదా డాక్టర్‌ని అడగండి.`,
    times: (n) => `రోజుకు ${n} సార్లు`,
    one: { days: "రోజు", weeks: "వారం", months: "నెల" },
    asSaid: (t) => `డాక్టర్ చెప్పింది: “${t}”`,
    comeBackWhen: (c) => `మళ్ళీ చూపించుకోవడానికి రండి — డాక్టర్ చెప్పింది: “${c}”.`,
    tests: (n) => `చేయించుకోవలసిన పరీక్షలు: ${n}.`,
    referral: (to) => `డాక్టర్ మిమ్మల్ని ఇక్కడికి పంపారు: ${to}.`,
  },
  "bn-IN": {
    hello: (n) => `নমস্কার ${n}।`,
    morning: "সকালে",
    afternoon: "দুপুরে",
    night: "রাতে",
    and: "এবং",
    after_food: "খাবারের পরে",
    before_food: "খাবারের আগে",
    with_food: "খাবারের সাথে",
    empty_stomach: "খালি পেটে",
    bedtime: "রাতে শোয়ার আগে",
    when_needed: "প্রয়োজনে",
    once_now: "এখন একবার",
    days: "দিন",
    weeks: "সপ্তাহ",
    months: "মাস",
    forDuration: (n, u) => `${n} ${u}`,
    stop: "।",
    tablet: "ট্যাবলেট",
    capsule: "ক্যাপসুল",
    comeBack: (n, u) => `${n} ${u} পরে আবার দেখাতে আসুন।`,
    earlierIf: "কষ্ট বাড়লে আগেই আসুন।",
    closing: (d) => `— ${d}। কোনো সন্দেহ থাকলে ফার্মাসিস্ট বা ডাক্তারকে জিজ্ঞাসা করুন।`,
    times: (n) => `দিনে ${n} বার`,
    asSaid: (t) => `ডাক্তার বলেছেন: “${t}”`,
    comeBackWhen: (c) => `আবার দেখাতে আসুন — ডাক্তার বলেছেন: “${c}”।`,
    tests: (n) => `যে পরীক্ষাগুলো করাতে হবে: ${n}।`,
    referral: (to) => `ডাক্তার আপনাকে এখানে পাঠিয়েছেন: ${to}।`,
  },
  "mr-IN": {
    hello: (n) => `नमस्कार ${n}.`,
    morning: "सकाळी",
    afternoon: "दुपारी",
    night: "रात्री",
    and: "आणि",
    after_food: "जेवणानंतर",
    before_food: "जेवणापूर्वी",
    with_food: "जेवणासोबत",
    empty_stomach: "उपाशीपोटी",
    bedtime: "रात्री झोपताना",
    when_needed: "गरज असल्यास",
    once_now: "आता एकदा",
    days: "दिवस",
    weeks: "आठवडे",
    months: "महिने",
    forDuration: (n, u) => `${n} ${u}`,
    stop: ".",
    tablet: "गोळी",
    capsule: "कॅप्सूल",
    comeBack: (n, u) => `${n} ${u} नंतर पुन्हा दाखवायला या.`,
    earlierIf: "त्रास वाढला तर आधी या.",
    closing: (d) => `— ${d}. काही शंका असल्यास फार्मासिस्ट किंवा डॉक्टरांना विचारा.`,
    times: (n) => `दिवसातून ${n} वेळा`,
    one: { days: "दिवस", weeks: "आठवडा", months: "महिना" },
    asSaid: (t) => `डॉक्टरांनी सांगितले: “${t}”`,
    comeBackWhen: (c) => `पुन्हा दाखवायला या — डॉक्टरांनी सांगितले: “${c}”.`,
    tests: (n) => `करून घ्यायच्या तपासण्या: ${n}.`,
    referral: (to) => `डॉक्टरांनी तुम्हाला येथे पाठवले आहे: ${to}.`,
  },
  "en-IN": {
    hello: (n) => `Hello ${n}.`,
    morning: "morning",
    afternoon: "afternoon",
    night: "night",
    and: "and",
    after_food: "after food",
    before_food: "before food",
    with_food: "with food",
    empty_stomach: "on an empty stomach",
    bedtime: "at bedtime",
    when_needed: "only when needed",
    once_now: "once, now",
    days: "days",
    weeks: "weeks",
    months: "months",
    forDuration: (n, u) => `for ${enAmount(n, u)}`,
    stop: ".",
    tablet: "tablet",
    capsule: "capsule",
    comeBack: (n, u) => `Come back after ${enAmount(n, u)}.`,
    earlierIf: "Come earlier if you feel worse.",
    closing: (d) => `— ${d}. If you have any doubt, ask the pharmacist or the doctor.`,
    times: (n) => `${n} times a day`,
    asSaid: (t) => t,
    comeBackWhen: (c) => `Come back ${c}.`,
    tests: (n) => `Tests to get done: ${n}.`,
    referral: (to) => `The doctor has referred you to: ${to}.`,
  },
};

type Phrase = { match: RegExp; text: Record<LangCode, string> };

/** Common advice, in each language. The first that matches says the whole line; most specific first. */
const ADVICE: Phrase[] = [
  // The knee journey's discharge (BUG-143): every part must be there, so that nothing is added or lost.
  {
    match:
      /^(?=.*\bphysio(?:therapy)?\b)(?=.*\bwalk(?:ing)?\b)(?=.*\bwalker\b)(?=.*\b(?:every ?day|daily)\b)/i,
    text: {
      "hi-IN": "रोज़ फ़िज़ियोथेरेपी करें और वॉकर के सहारे चलें।",
      "kn-IN": "ಪ್ರತಿದಿನ ಫಿಸಿಯೋಥೆರಪಿ ಮಾಡಿ ಮತ್ತು ವಾಕರ್ ಸಹಾಯದಿಂದ ನಡೆಯಿರಿ.",
      "ta-IN": "தினமும் பிசியோதெரபி செய்யுங்கள், வாக்கர் உதவியுடன் நடங்கள்.",
      "te-IN": "ప్రతిరోజూ ఫిజియోథెరపీ చేయండి, వాకర్ సహాయంతో నడవండి.",
      "bn-IN": "প্রতিদিন ফিজিওথেরাপি করুন আর ওয়াকারের সাহায্যে হাঁটুন।",
      "mr-IN": "रोज फिजिओथेरपी करा आणि वॉकरच्या आधाराने चाला.",
      "en-IN": "Do physiotherapy and walk with the walker every day.",
    },
  },
  {
    match: /^(?=.*\bcalf\b)(?=.*\bswell)(?=.*\bbreathless)(?=.*\b(?:at once|immediately|right away)\b)/i,
    text: {
      "hi-IN": "पिंडली में सूजन हो या साँस फूले, तो तुरंत अस्पताल आएँ।",
      "kn-IN": "ಕಾಲಿನ ಮೀನಖಂಡ ಊದಿಕೊಂಡರೆ ಅಥವಾ ಉಸಿರಾಟದ ತೊಂದರೆಯಾದರೆ, ತಕ್ಷಣ ಆಸ್ಪತ್ರೆಗೆ ಬನ್ನಿ.",
      "ta-IN": "கெண்டைக்கால் வீங்கினாலோ மூச்சுத் திணறினாலோ உடனே மருத்துவமனைக்கு வாருங்கள்.",
      "te-IN": "పిక్క వాచినా, ఆయాసంగా అనిపించినా వెంటనే ఆసుపత్రికి రండి.",
      "bn-IN": "পায়ের ডিম ফুলে গেলে বা শ্বাসকষ্ট হলে সঙ্গে সঙ্গে হাসপাতালে আসুন।",
      "mr-IN": "पोटरी सुजली किंवा धाप लागली, तर लगेच रुग्णालयात या.",
      "en-IN": "If your calf swells or you feel breathless, come to the hospital at once.",
    },
  },
  {
    match: /saline gargles?|salt water gargles?|gargles?/i,
    text: {
      "hi-IN": "गुनगुने नमक वाले पानी से गरारे करें।",
      "kn-IN": "ಉಗುರುಬೆಚ್ಚಗಿನ ಉಪ್ಪು ನೀರಿನಿಂದ ಗಾರ್ಗಲ್ ಮಾಡಿ.",
      "ta-IN": "வெதுவெதுப்பான உப்புத் தண்ணீரில் வாய் கொப்பளியுங்கள்.",
      "te-IN": "గోరువెచ్చని ఉప్పు నీటితో పుక్కిలించండి.",
      "bn-IN": "হালকা গরম নুন জলে গার্গল করুন।",
      "mr-IN": "कोमट मिठाच्या पाण्याने गुळण्या करा.",
      "en-IN": "Gargle with warm salt water.",
    },
  },
  {
    match: /fluids|water|drink/i,
    text: {
      "hi-IN": "पानी और तरल ज़्यादा पिएँ।",
      "kn-IN": "ಹೆಚ್ಚು ನೀರು ಮತ್ತು ದ್ರವಗಳನ್ನು ಕುಡಿಯಿರಿ.",
      "ta-IN": "நிறைய தண்ணீர் குடியுங்கள்.",
      "te-IN": "నీళ్ళు ఎక్కువగా తాగండి.",
      "bn-IN": "বেশি করে জল খান।",
      "mr-IN": "भरपूर पाणी प्या.",
      "en-IN": "Drink plenty of fluids.",
    },
  },
  {
    match: /steam/i,
    text: {
      "hi-IN": "भाप लें।",
      "kn-IN": "ಆವಿ ತೆಗೆದುಕೊಳ್ಳಿ.",
      "ta-IN": "ஆவி பிடியுங்கள்.",
      "te-IN": "ఆవిరి పట్టండి.",
      "bn-IN": "ভাপ নিন।",
      "mr-IN": "वाफ घ्या.",
      "en-IN": "Take steam inhalation.",
    },
  },
  {
    match: /\brest\b/i,
    text: {
      "hi-IN": "आराम करें।",
      "kn-IN": "ವಿಶ್ರಾಂತಿ ತೆಗೆದುಕೊಳ್ಳಿ.",
      "ta-IN": "ஓய்வு எடுங்கள்.",
      "te-IN": "విశ్రాంతి తీసుకోండి.",
      "bn-IN": "বিশ্রাম নিন।",
      "mr-IN": "आराम करा.",
      "en-IN": "Take rest.",
    },
  },
  {
    match: /oily|spicy|fried/i,
    text: {
      "hi-IN": "तला और मसालेदार खाना न खाएँ।",
      "kn-IN": "ಎಣ್ಣೆ ಮತ್ತು ಖಾರದ ಆಹಾರ ತಿನ್ನಬೇಡಿ.",
      "ta-IN": "எண்ணெய் மற்றும் காரமான உணவைத் தவிர்க்கவும்.",
      "te-IN": "నూనె, కారం ఎక్కువ ఉన్న ఆహారం తినకండి.",
      "bn-IN": "তেল-মশলাদার খাবার খাবেন না।",
      "mr-IN": "तेलकट आणि तिखट खाऊ नका.",
      "en-IN": "Avoid oily and spicy food.",
    },
  },
];

/** Common notes a doctor adds to one medicine, in each language (BUG-143). Other notes are not said. */
const RX_NOTES: Phrase[] = [
  {
    match: /\bif (?:the )?pain is (?:severe|bad|too much)\b|\bsevere pain\b/i,
    text: {
      "hi-IN": "सिर्फ़ तेज़ दर्द होने पर",
      "kn-IN": "ನೋವು ತೀವ್ರವಾಗಿದ್ದರೆ ಮಾತ್ರ",
      "ta-IN": "வலி கடுமையாக இருந்தால் மட்டும்",
      "te-IN": "నొప్పి తీవ్రంగా ఉంటేనే",
      "bn-IN": "শুধু ব্যথা বেশি হলে",
      "mr-IN": "फक्त वेदना तीव्र असल्यास",
      "en-IN": "only if the pain is severe",
    },
  },
  {
    match: /\bcontinue (?:it |this |the same )?as before\b|\bcontinue the same\b/i,
    text: {
      "hi-IN": "पहले की तरह जारी रखें",
      "kn-IN": "ಮೊದಲಿನಂತೆ ಮುಂದುವರಿಸಿ",
      "ta-IN": "முன்பு போலவே தொடருங்கள்",
      "te-IN": "ఇంతకు ముందులాగే కొనసాగించండి",
      "bn-IN": "আগের মতোই চালিয়ে যান",
      "mr-IN": "पूर्वीप्रमाणेच सुरू ठेवा",
      "en-IN": "continue as before",
    },
  },
  {
    match: /\bblood thinner\b|\bprevents? (?:blood )?clots?\b/i,
    text: {
      "hi-IN": "खून पतला करने की दवा, थक्के रोकने के लिए",
      "kn-IN": "ರಕ್ತ ತೆಳುಗೊಳಿಸುವ ಔಷಧ, ಹೆಪ್ಪುಗಟ್ಟುವುದನ್ನು ತಡೆಯಲು",
      "ta-IN": "இரத்தம் உறைவதைத் தடுக்கும் மருந்து",
      "te-IN": "రక్తం పలుచబడే మందు, గడ్డలు కట్టకుండా",
      "bn-IN": "রক্ত পাতলা করার ওষুধ, জমাট বাঁধা আটকাতে",
      "mr-IN": "रक्त पातळ करणारे औषध, गुठळ्या होऊ नयेत म्हणून",
      "en-IN": "a blood thinner, to prevent clots",
    },
  },
];

/** The unit word for `n` of `unit` in a language: the singular for one where it differs (BUG-123). */
export function unitWord(lang: LangCode, unit: DurationUnit, n: number): string {
  const w = WORDS[lang];
  return (n === 1 ? w.one?.[unit] : undefined) ?? w[unit];
}

/** A doctor's advice in her language when it is a common one, else as the doctor said it. */
export function adviceText(text: string, lang: LangCode): string {
  return ADVICE.find((a) => a.match.test(text))?.text[lang] ?? text;
}

/** An advice line of the instructions: in her language, or the doctor's own words, quoted (BUG-143). */
function adviceLine(text: string, lang: LangCode): string {
  return ADVICE.find((a) => a.match.test(text))?.text[lang] ?? WORDS[lang].asSaid(text);
}

/** Her next visit as the instructions say it (BUG-144); a next visit given only as a condition is quoted. */
export function followUpText(fu: FollowUp | null, lang: LangCode): string | null {
  if (!fu) return null;
  const w = WORDS[lang];
  if (fu.afterValue != null && fu.afterUnit)
    return (
      w.comeBack(fu.afterValue, unitWord(lang, fu.afterUnit, fu.afterValue)) +
      (fu.condition ? " " + w.earlierIf : "")
    );
  const condition = fu.condition?.trim().replace(/[.।]+$/, "");
  return condition ? w.comeBackWhen(condition) : null;
}

function whenText(rx: RxItem, w: Words): string {
  if (rx.frequency === "SOS") return w.when_needed;
  if (rx.frequency === "STAT") return w.once_now;
  if (rx.pattern) {
    const parts = rx.pattern.split("-");
    if (parts.length === 3) {
      const slots = [w.morning, w.afternoon, w.night].filter((_, i) => parts[i] !== "0");
      if (rx.pattern === "0-0-1" && rx.timing === "bedtime") return w.bedtime;
      return slots.length > 1
        ? slots.slice(0, -1).join(", ") + ` ${w.and} ` + slots[slots.length - 1]
        : (slots[0] ?? "");
    }
    return w.times(parts.length);
  }
  return "";
}

function doseText(rx: RxItem, w: Words): string {
  if (!rx.dose) return "";
  return rx.dose.replace(/tablet/, w.tablet).replace(/capsule/, w.capsule);
}

/** One medicine as the instructions say it: "PARACETAMOL 650 — 1 tablet, morning and night, after food, for 3 days." */
export function rxInstructionLine(rx: RxItem, lang: LangCode): string {
  const w = WORDS[lang];
  const name = [rxDisplayName(rx), rx.strength?.replace(/\s*(mg|mcg|ml|g|%)$/i, "")]
    .filter(Boolean)
    .join(" ");
  const timing =
    rx.timing && rx.timing !== "any" && !(rx.timing === "bedtime" && rx.pattern === "0-0-1")
      ? w[rx.timing]
      : "";
  const dur =
    rx.durationValue != null && rx.durationUnit
      ? w.forDuration(rx.durationValue, unitWord(lang, rx.durationUnit, rx.durationValue))
      : "";
  const note = rx.instructions
    ? RX_NOTES.find((n) => n.match.test(rx.instructions ?? ""))?.text[lang]
    : undefined;
  const bits = [doseText(rx, w), whenText(rx, w), timing, dur, note].filter(Boolean).join(", ");
  return `${name} — ${bits}${w.stop}`;
}

export function templateInstructions(
  note: ConsultationNote,
  lang: LangCode,
  patientFirstName: string,
  doctorName: string,
): string {
  const w = WORDS[lang];
  const lines: string[] = [w.hello(patientFirstName)];
  for (const rx of note.plan.rx) lines.push(rxInstructionLine(rx, lang));
  for (const a of note.plan.advice) lines.push(adviceLine(a.text, lang));
  const tests = note.plan.investigations.map((i) => i.name.trim()).filter(Boolean);
  if (tests.length) lines.push(w.tests(tests.join(", ")));
  if (note.plan.referral?.to.trim()) lines.push(w.referral(note.plan.referral.to.trim()));
  const next = followUpText(note.plan.followUp, lang);
  if (next) lines.push(next);
  lines.push(w.closing(doctorName));
  return lines.join("\n");
}
