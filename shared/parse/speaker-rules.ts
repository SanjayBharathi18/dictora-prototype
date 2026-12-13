/**
 * Who said it, when the speech service could not tell. The browser mic gives every line as
 * "unknown", often with no punctuation and in two languages at once. These rules split such a line where
 * the voice plausibly changes (a sentence end, a "?", a question followed by its answer) and guess each
 * part's speaker: the doctor (questions, instructions, exam commands, dictated findings), the patient
 * (first-person talk) or a companion (third-person talk about the patient, or "my daughter …", which also
 * names the relation). When unsure they keep the old rule: a question is the doctor's, anything else the
 * patient's. Pure functions; explicit speaker tags never come here.
 */
import { anyScriptWord } from "./words.ts";

export type Role = "doctor" | "patient" | "companion";
export type SpeakerContext = { patientAgeYears?: number | null };
export type Utterance = { text: string; speaker: Role; label: string | null };

const W = (...parts: string[]) => anyScriptWord(parts.join("|"));
const set = (src: string) => new Set(src.normalize("NFC").split("|"));

// ---------------------------------------------------------------- questions

/*
 * Without the speech service there are no [English: …] lines and often no "?" (the browser mic adds
 * none), so a question is also found by its words: English and romanised openers at the start, and
 * Indian-language question words anywhere, as Hindi puts "kab" mid-sentence and Tamil, Telugu
 * and Kannada put theirs late ("fever evlo naal irukku"). "koi nahi" ("none") is an answer, not a question;
 * "since three days" is an answer too, only "since when" asks.
 */
const QUESTION_MARK = /[?？]\s*$/;
const QUESTION_START =
  /^(?:(?:and|so|ok|okay|achha|accha|haan|ji)\s+)?(since\s+(?:when|how|kab)|how|what|when|where|which|why|any|do you|did you|are you|is there|is it|have you|has it|does it|can you|enu|yenu|eppo|enna|ela|emi|ki|kobe|kay|kadhi)\b/i;
const QUESTION_WORD = W(
  "kab|kya|kaise|kaisa|kaisi|kitne|kitna|kitni|kahan|kahaan|kaun|kyun|kyon|koi(?!\\s+(?:bhi\\s+)?nahi)",
  "क्या|कब|कैसे|कैसा|कैसी|कितने|कितना|कितनी|कहाँ|कहां|कौन|क्यों|कोई(?!\\s+(?:भी\\s+)?नहीं)",
  "ಏನು|ಯಾವಾಗ|ಎಷ್ಟು|ಹೇಗೆ|ಎಲ್ಲಿ|ಯಾಕೆ|என்ன|எப்போது|எப்போ|எவ்வளவு|எத்தனை|எப்படி|எங்கே|இருக்கா|உண்டா",
  "ఏమి|ఎప్పుడు|ఎంత|ఎన్ని|ఎలా|ఎక్కడ|ఎందుకు|কী|কি|কখন|কত|কেমন|কোথায়|काय|कधी|किती|कसे|कसा|कशी|कुठे",
  "evlo|evvalavu|ethana|ethanai|eppo|eppadi|epdi|ennachu|ennaachu|enna|yaaru|edhukku|irukka|irukkaa|iruka|irukkudha",
  "emaindi|enti|entha|enni|eppudu|ekkada|enduku|unda|undaa|undha|vachinda",
  "yaavaga|yavaga|eshtu|estu|hege|elli|yaake|enaytu|enaaythu|ideya|idya|idiya",
  // Polite "did you …?" endings: Tamil "saapteengala", Telugu "tinnara".
  "[a-z]{3,}(?:eengala|eengalaa|ingala|ingalaa|nnara|nnaara)",
);

/** True when the words ask something: a "?", an opening question word, or a question word anywhere. */
export function asks(text: string): boolean {
  return QUESTION_MARK.test(text) || QUESTION_START.test(text) || QUESTION_WORD.test(text);
}

/** "Dictora next": a command to the app, not part of the conversation. */
export function isCommand(text: string): boolean {
  return /^\s*(dictora|dictara|diktora)\b/i.test(text);
}

// ---------------------------------------------------------------- who is speaking

const FIRST_PERSON = W(
  "i|i'm|im|i've|ive|i'd|i'll|my|mine|myself",
  "mujhe|mujhko|muje|meko|mereko|mera|meri|mere|main|mai|maine|मुझे|मुझको|मेरा|मेरी|मेरे|मैं|मैंने|मेरेको",
  "enakku|enaku|naan|naa|en|ennoda|enoda|ennudaya|ennai|எனக்கு|நான்|என்|என்னோட|என்னுடைய|என்னை",
  "nanage|nange|naanu|nanu|nanna|ನನಗೆ|ನಂಗೆ|ನಾನು|ನನ್ನ|naaku|naku|nenu|naadi|nannu|నాకు|నేను|నా|నన్ను",
  "ami|amar|amake|amay|আমি|আমার|আমাকে|mala|maza|mazi|maze|majha|majhi|majhe|मला|मी|माझा|माझी|माझे",
  "enikku|njan|ente|എനിക്ക്|ഞാൻ|എന്റെ",
);
/** "me" is weak: the doctor says "show me your tongue". */
const ME = W("me");
const THIRD_PERSON = W(
  "he|she|him|her|his|hers|himself|herself",
  "usko|usse|unko|unhe|unhen|isko|inko|inhe|उसको|उन्हें|उनको|इसको|इनको|इन्हें",
  "avalukku|avaluku|avanukku|avanuku|avangalukku|aval|avan|ava|avanga|avaru|avarukku|ivalukku|ivanukku|ival|ivan|ivanga",
  "அவளுக்கு|அவனுக்கு|அவங்களுக்கு|அவருக்கு|அவள்|அவன்|அவங்க|அவர்|இவளுக்கு|இவனுக்கு|இவங்களுக்கு|இவள்|இவன்|இவங்க",
  "avalige|avanige|avarige|avalu|avanu|ivalige|ivanige|ivarige|ivalu|ivanu|ಅವಳಿಗೆ|ಅವನಿಗೆ|ಅವರಿಗೆ|ಅವಳು|ಅವನು|ಇವಳಿಗೆ|ಇವನಿಗೆ",
  "atanu|athanu|aame|ame|aameki|ameki|ataniki|athaniki|vaadu|vaadiki|aayana|aavida",
  "అతను|ఆమె|ఆమెకు|అతనికి|వాడు|వాడికి|ఆయన|ఆవిడ|tyala|tila|tyacha|ticha|tyachi|tichi|त्याला|तिला|त्याचा|तिचा|त्यांना",
  "ওর|ওকে|ওদের|তার|তাকে|উনি|ওনার|അവൾക്ക്|അവന്|അവൻ|അവൾ",
);
/**
 * Hindi words that are as often "that" or "it" as "her": "wo dawai", "iske baad", "use lene se". They lean
 * to a companion only when the patient is a child.
 */
const THIRD_PERSON_WEAK = W(
  "wo|woh|vo|voh|use|ise|uska|uski|uske|iska|iski|iske|unka|unki|unke|inka|inki|inke",
  "वह|वो|उसे|इसे|उसका|उसकी|उसके|इसका|इसकी|इसके|उनका|उनकी|उनके|इनका|इनकी|इनके",
);
/** Bengali "or" (her) and "take" (him) are English words too: only in a Bengali line. */
const THIRD_PERSON_BN = W("or|ore|oke|oder|tar|take|uni|onar");

const YES =
  "yes|yeah|yep|yup|haan|haa|han|haanji|aama|aamaa|aamam|amam|aamanga|houdu|haudu|avunu|avunandi|हाँ|हां|ஆமா|ஆமாம்|ஆமாங்க|ಹೌದು|అవును|అవునండి|হ্যাঁ";
const NO =
  "no|nope|nahi|nahin|nai|illa|illai|illanga|illey|ille|ledu|ledandi|kaadu|nako|नहीं|नही|இல்லை|இல்ல|இல்லங்க|ಇಲ್ಲ|లేదు|లేదండి|না";
const ANSWER_START = new RegExp(
  `^(?:ji\\s+)?(?:${YES}|${NO})(?![\\p{L}\\p{M}\\p{N}])`.normalize("NFC"),
  "iu",
);
/** The doctor does not call himself "doctor": "Doctor sahab, …" is the patient's side. */
const VOCATIVE =
  /^(?:doctor|dr\.?|daktar|doctorji|डॉक्टर|डाक्टर|டாக்டர்|ಡಾಕ್ಟರ್|డాక్టర్)(?![\p{L}\p{M}])|(?:doctor|डॉक्टर)\s+(?:sahab|saab|sahib|sir|ji|madam|garu|avare|साहब|साब|जी)[\s.!,]*$/iu;
const ACK =
  /^(?:(?:ok(?:ay)?|sari|seri|sare|theek hai|thik hai|theek|thik|accha|achha|acha|haan ji|ji)[\s,]+(?:doctor|dr|sir|madam)|thank\s*you|thanks|dhanyavaad|dhanyavad|nandri|dhanyavadagalu|dhanyavaadalu)(?![\p{L}\p{M}])/iu;

/** The patient's own worries, asked of the doctor: "kab tak theek hoga", "is it serious". */
const PATIENT_ASKS = W(
  "kab tak|theek ho(?:ga|gi|jayega|jaega|jaayega)|is it serious|will (?:it|she|he) (?:be|get) (?:ok|okay|fine|better)",
);

/**
 * A first-person request is the patient asking, whatever the verb: "please give me …",
 * "mujhe … dijiye", "enakku … kudunga", "nanage … kodi", "naaku … ivvandi".
 */
const REQUEST = W(
  "(?:give|get|prescribe|write)\\s+(?:me|us)",
  "(?:mujhe|mujhko|muje|hame|hamein|humein|मुझे|मुझको|हमें)(?:\\s+[\\p{L}\\p{M}]+){0,6}?\\s+(?:dijiye|dijie|de dijiye|de do|likh dijiye|दीजिए|दीजिये|दे दीजिए|दे दो|लिख दीजिए)",
  "(?:enakku|enaku|எனக்கு)(?:\\s+[\\p{L}\\p{M}]+){0,6}?\\s+(?:kudunga|kodunga|tharunga|thaanga|குடுங்க|கொடுங்க|தாங்க)",
  "(?:nanage|ನನಗೆ)(?:\\s+[\\p{L}\\p{M}]+){0,6}?\\s+(?:kodi|kodri|ಕೊಡಿ)",
  "(?:naaku|నాకు)(?:\\s+[\\p{L}\\p{M}]+){0,6}?\\s+(?:ivvandi|ఇవ్వండి)",
);

/** Commands, advice and exam instructions: the doctor's voice. */
const EN_COMMAND =
  /^(?:(?:ok(?:ay)?|so|now|please|and|then|also|just|first)[,\s]+)*(?:take|open|close|breathe|show|lie|sit|stand|say|stop|avoid|drink|eat|apply|continue|start|use (?:this|these|the|a|an|it|your|cream|drops|inhaler|spray|ointment|gel|lotion)|keep|follow|bring|give|come|go|turn|look|raise|lift|bend|relax|hold|put|check|repeat|complete|reduce|increase|wash|gargle|don't|dont|do not|never|let me|let us|let's|get (?:this|these|a|an|the|your|blood|urine|x-?ray|tests?|scan|ecg))\b/i;
const INSTRUCTION = W(
  "(?:you|she|he|they|baby|child|your (?:son|daughter|child|baby|mother|father|wife|husband)) (?:should|must|needs?(?: to)?|has to|have to|will need)",
  "twice (?:a|per) day|three times (?:a|per) day|come back|review after|follow up|follow-up|revisit",
  // Not "I will start / send …": a first-person future is anyone's. Examining and prescribing are the doctor's.
  "i(?:'ll| will| am going to| shall) (?:(?:check|examine|listen to) (?:your|the|you)|prescribe|refer)|we(?:'ll| will) (?:check|examine)",
  "no (?:oily|spicy|fried|cold|sweet|junk|outside|heavy) (?:food|things|items|drinks)",
  // Hindi polite commands ("lijiye", "khaiye", "लीजिए"), but not "liye" (for), "diye" (gave) or "chahiye" (need).
  "(?!(?:liye|diye|kiye|piye|jiye|siye|chahiye|kisliye|isliye|usliye)(?![a-z]))[a-z]+(?:iye|iyega|ijiye|ijie|aiye|aiyega)",
  "lijie|dijie|kijie|khaie|dikhaie|mat (?:khaiye|lijiye|kijiye|khana|lena|karna|khao|lo|piyo)",
  "dekh leta|dekh leti|dekhta hoon|dekhti hoon|check karta|check karti|likh deta|likh deti|likh raha|likh rahi",
  "(?!(?:किस|इस|उस)?लि(?:ए|ये)(?![\\p{L}\\p{M}])|चाहि(?:ए|ये)(?![\\p{L}\\p{M}]))[\\p{L}\\p{M}]+(?:िए|िये|इए|इये)",
  "koodadhu|koodathu|kudathu|paakren|paakkuren|kudukkuren|kudukkaren|ezhudhi tharen|ezhuthi tharen",
  "(?!(?:சரி|இல்லி|நன்றி)ங்க)[\\p{L}\\p{M}]+(?:ுங்க|ிங்க|ுங்கள்|ுங்கோ)|வாங்க|போங்க|கூடாது",
  // Kannada, Telugu, Marathi, Bengali, Malayalam commands.
  "tagolli|tagoli|thagoli|thagolli|tegedukolli|thegedukolli|tinni|thinni|kudiyiri|banni|torisi|thorisi|tegi|thegi|malagi|madisi|maadisi",
  "ತಗೊಳ್ಳಿ|ತೆಗೆದುಕೊಳ್ಳಿ|ತಿನ್ನಿ|ಕುಡಿಯಿರಿ|ಬನ್ನಿ|ತೋರಿಸಿ|ತೆಗೆಯಿರಿ|ಮಲಗಿ|ಮಾಡಿಸಿ",
  "veskondi|vesukondi|veyyandi|teesukondi|tisukondi|tinandi|tinnandi|tagandi|taagandi|chupinchandi|choopinchandi|terandi",
  "teravandi|padukondi|kurchondi|cheyyandi|cheyinchukondi|aapandi|vaadandi|vadandi|maanandi|manandi",
  "వేసుకోండి|తీసుకోండి|తినండి|తాగండి|చూపించండి|తెరవండి|పడుకోండి|కూర్చోండి|చేయండి|చేయించుకోండి|ఆపండి|వాడండి|మానండి",
  "ghya|ghyaa|ghyava|dakhva|khaben|niben|neben|korun|kazhikkanam|kudikkanam|varanam",
);
/*
 * Romanised Tamil polite commands end in -unga / -inga ("saapdunga", "kaattunga"), but so do Hindi
 * first-person futures ("karunga", "aaunga": "I will …"). They are commands only in a Tamil line (a ta-IN
 * line or Tamil words) with no Hindi in it; in a Hindi line they are the speaker's own "I will".
 */
const UNGA = W("(?!(?:sar|ser|ill|nandr)[iu]nga(?![a-z]))[a-z]{2,}(?:unga|ungo|inga|ungal)|vaanga|ponga");
const HINDI_FUTURE = W("[a-z]{2,}(?:unga|ungi|oonga|oongi)|[\\p{L}\\p{M}]+(?:ूंगा|ूँगा|ूंगी|ूँगी|ऊंगा|ऊँगा|ऊंगी|ऊँगी)");
const TAMIL_WORD = W(
  "indha|intha|andha|antha|idhu|adhu|vaaya|vaai|naakku|maathirai|mathirai|rendu|moonu|naal|naala|vela|neenga|unga",
  "enakku|enaku|enna|illa|illai|aama|irukku|irukka|saapadu|kaichal|kaaichal|vali|thalai|nethu|innaiku|ippo|appo",
  "konjam|romba|nalla|udambu|vayiru|kaal|thirandhu|moochu|thookkam|varala",
);
const HINDI_WORD = W(
  "main|mai|mujhe|mujhko|mera|meri|mere|hai|hain|hoon|hun|tha|thi|kal|se|theek|thik|nahi|nahin|ko|ka|ki|ke|mein",
  "aur|bhi|kya|roz|subah|shaam|baad|pehle|dawai|dikhane|phir|zaroor|accha|achha|ek|din|hafte|hafta",
);

/** The examining doctor's own hands in a question: "does it hurt when I press here". */
const EXAM_CLAUSE = W(
  "(?:when|if|while|as) i (?:press|touch|move|bend|lift|tap|push|hold|turn|squeeze|pinch|straighten|raise|rotate)",
);

/** Clinical English: a weak sign alone (patients say "BP" and "tablet" too), strong together. */
const CLINICAL =
  /(?<![\p{L}\p{M}\p{N}])(?:bp|blood pressure|pulse|spo2|saturation|temperature|temp|chest (?:is )?clear|congested|enlarged|tender(?:ness)?|crepitations?|wheeze|auscultation|abdomen|bilateral|diagnosis|impression|rule out|investigations?|cbc|crp|esr|x-?ray|ecg|usg|ultrasound|mri|ct scan|blood test|urine test|prescri(?:be|ption)|antibiotics?|tablets?|syrup|capsules?|injection|mg|ml|twice daily|once daily|after food|before food|empty stomach|\d+\s*(?:by|\/)\s*\d+)(?![\p{L}\p{M}\p{N}])/giu;

/** A measured reading said aloud ("130 by 80") is the doctor's more often than not. */
const READING = /\d+\s*(?:by|\/)\s*\d+/;

// ---------------------------------------------------------------- relations ("my daughter")

type Kin = "Parent" | "Husband" | "Wife" | "Son or daughter" | "Family";
/** Checked in this order: "mother-in-law" is family before "mother" is a parent. */
const KIN_ORDER: Kin[] = ["Family", "Parent", "Husband", "Wife", "Son or daughter"];
const EN_KIN: Record<Kin, string> = {
  Family:
    "mother[- ]in[- ]law|father[- ]in[- ]law|brother|sister|grandmother|grandma|grandfather|grandpa|granny|uncle|aunt|aunty|auntie|nephew|niece|grandson|granddaughter|cousin|relative|friend|neighbou?r",
  Parent: "daughter|son|baby|child|kid|boy|girl|little one",
  Husband: "wife",
  Wife: "husband",
  "Son or daughter": "mother|mom|mum|mummy|father|dad|daddy",
};
/** A possessive ("meri", "en", "nanna", "maa") and the relation words that follow it in that language. */
const KIN_GROUPS: { pos: string | null; suffix: boolean; kin: Partial<Record<Kin, string>> }[] = [
  { pos: "my|our", suffix: false, kin: {} },
  {
    pos: "meri|mera|mere|hamari|hamara|hamare|मेरी|मेरा|मेरे|हमारी|हमारा|हमारे",
    suffix: false,
    kin: {
      Family:
        "bhai|bhaiya|behen|bahan|didi|dadi|dada|nani|nana|chacha|chachi|mama|mami|sasur|saas|bahu|bhabhi|भाई|बहन|दीदी|दादी|दादा|नानी|नाना|सास|ससुर|बहू",
      Parent:
        "beti|bitiya|beta|bete|bachcha|bachche|bachha|baccha|bacche|bachchi|bacchi|bachi|munna|munni|बेटी|बिटिया|बेटा|बेटे|बच्चा|बच्ची|बच्चे",
      Husband: "biwi|bibi|patni|gharwali|बीवी|पत्नी|घरवाली",
      Wife: "pati|gharwale|gharwala|पति|घरवाले",
      "Son or daughter":
        "maa|mummy|mumma|mataji|mata ji|ammi|papa|pitaji|pita ji|abba|abbu|माँ|मां|मम्मी|माताजी|पापा|पिताजी|अम्मी|अब्बू",
    },
  },
  {
    pos: "en|enga|ennoda|enoda|engaloda|engal|என்|எங்க|என்னோட|எங்களோட|எங்கள்",
    suffix: true,
    kin: {
      Family:
        "thambi|anna|akka|thangachi|thangai|paati|thatha|maamiyar|mamiyar|maamanaar|mamanar|தம்பி|அண்ணா|அண்ணன்|அக்கா|தங்கச்சி|பாட்டி|தாத்தா|மாமியார்|மாமனார்",
      Parent:
        "ponnu|penn|magal|paiyan|payyan|magan|kuzhandhai|kozhandhai|kuzhanthai|kulandhai|pappa|paapa|pulla|பொண்ணு|பெண்|மகள்|பையன்|மகன்|குழந்தை|பாப்பா|புள்ள",
      Husband: "manaivi|pondatti|மனைவி|பொண்டாட்டி",
      Wife: "purushan|veetukaarar|veetukarar|kanavar|புருஷன்|வீட்டுக்காரர்|கணவர்",
      "Son or daughter": "amma|appa|அம்மா|அப்பா",
    },
  },
  {
    pos: "nanna|namma|ನನ್ನ|ನಮ್ಮ",
    suffix: true,
    kin: {
      Family: "tamma|anna|akka|thangi|ajji|ajja|ತಮ್ಮ|ಅಣ್ಣ|ಅಕ್ಕ|ತಂಗಿ|ಅಜ್ಜಿ|ಅಜ್ಜ",
      Parent: "magal|maga|magu|kanda|ಮಗಳ|ಮಗ|ಮಗು",
      Husband: "hendathi|hendti|hendthi|ಹೆಂಡತಿ",
      Wife: "ganda|ಗಂಡ",
      "Son or daughter": "amma|appa|avva|ಅಮ್ಮ|ಅಪ್ಪ",
    },
  },
  {
    pos: "maa|naa|mana|మా|నా|మన",
    suffix: true,
    kin: {
      Family: "tammudu|anna|akka|chelli|ammamma|nanamma|tatayya|thatha|తమ్ముడు|అన్న|అక్క|చెల్లి|అమ్మమ్మ|నానమ్మ|తాతయ్య",
      Parent:
        "ammayi|ammai|abbayi|abbai|papa|paapa|baabu|babu|pilla|kooturu|koduku|అమ్మాయి|అబ్బాయి|పాప|బాబు|పిల్ల|కూతురు|కొడుకు",
      Husband: "bharya|bhaarya|aavida|భార్య|ఆవిడ",
      Wife: "bhartha|aayana|భర్త|ఆయన",
      "Son or daughter": "amma|nanna|అమ్మ|నాన్న",
    },
  },
  {
    pos: "amar|amader|আমার|আমাদের",
    suffix: false,
    kin: {
      Family: "bhai|bon|dida|dadu|ভাই|বোন",
      Parent: "meye|chhele|chele|baccha|মেয়ে|ছেলে|বাচ্চা",
      Husband: "bou|stri|বউ|স্ত্রী",
      Wife: "swami|স্বামী",
      "Son or daughter": "ma|baba|মা|বাবা",
    },
  },
  {
    pos: "maza|mazi|maze|majha|majhi|majhe|amchi|amcha|amche|माझा|माझी|माझे|आमची|आमचा|आमचे",
    suffix: false,
    kin: {
      Family: "bhau|bahin|aaji|ajoba|भाऊ|बहीण|आजी|आजोबा",
      Parent: "mulgi|mulga|bal|baal|मुलगी|मुलगा|बाळ",
      Husband: "bayko|बायको",
      Wife: "navra|नवरा",
      "Son or daughter": "aai|baba|vadil|आई|बाबा|वडील",
    },
  },
  {
    pos: "ente|എന്റെ",
    suffix: true,
    kin: {
      Parent: "makal|makan|kunju|kutti|മകൾ|മകൻ|കുഞ്ഞ്|കുട്ടി",
      Husband: "bharya|ഭാര്യ",
      Wife: "bharthavu|ഭർത്താവ്",
      "Son or daughter": "amma|achan|അമ്മ|അച്ഛൻ",
    },
  },
  // Said without "my", the case ending still says it is about someone else: "ponnukku" (to the daughter).
  {
    pos: null,
    suffix: false,
    kin: {
      Parent:
        "ponnukku|ponnu ku|paiyanukku|paiyan ku|kuzhandhaikku|kuzhandhai ku|kozhandhaikku|pappakku|பொண்ணுக்கு|பையனுக்கு|குழந்தைக்கு|magalige|maganige|maguvige|ಮಗಳಿಗೆ|ಮಗನಿಗೆ|ಮಗುವಿಗೆ|ammayiki|abbayiki|papaki|babuki|అమ్మాయికి|అబ్బాయికి|పాపకి|బాబుకి|beti ko|bete ko|bachche ko|bacche ko|बेटी को|बेटे को|बच्चे को",
      Husband: "manaivikku|மனைவிக்கு|biwi ko|patni ko|पत्नी को",
      Wife: "pati ko|पति को",
      "Son or daughter":
        "ammavukku|ammaku|amma ku|appavukku|appaku|appa ku|அம்மாவுக்கு|அப்பாவுக்கு|ammanige|appanige|ಅಮ್ಮನಿಗೆ|ಅಪ್ಪನಿಗೆ|ammaki|nannaki|అమ్మకి|నాన్నకి|maa ko|mummy ko|papa ko|माँ को|मां को|पापा को",
    },
  },
];
const ADJ = "(?:(?:little|small|younger|elder|chhoti|chhota|chinna|periya)\\s+)?";
const KIN_RES: [Kin, RegExp][] = KIN_ORDER.flatMap((k) =>
  KIN_GROUPS.flatMap((g): [Kin, RegExp][] => {
    const nouns = [g.kin[k], g.pos ? EN_KIN[k] : undefined].filter(Boolean).join("|");
    if (!nouns) return [];
    const head = g.pos ? `(?:${g.pos})\\s+${ADJ}` : "";
    return [[k, anyScriptWord(`${head}(?:${nouns})${g.suffix ? "[\\p{L}\\p{M}]*" : ""}`)]];
  }),
);
/** A relative's long-term illness or death is the patient's family history, not a companion speaking. */
const FAMILY_HISTORY = W(
  "diabetes|diabetic|sugar|bp|blood pressure|hypertension|thyroid|asthma|heart attack|heart disease|cancer|stroke|paralysis",
  "tb|tuberculosis|history|died|expired|passed away|death|शुगर|बीपी|मधुमेह|थायराइड|दमा|कैंसर",
);
const PAST = W("had|was|were|died|expired|tha|thi|था|थी");

/** The companion's relation as seen from her side ("my daughter" → "Parent"), or null. */
function relation(text: string, age: number | null | undefined): Kin | null {
  const kin = KIN_RES.find(([, re]) => re.test(text))?.[0];
  if (!kin) return null;
  // A young patient's "my mother" is her own mother: history, not a son speaking for her.
  if (kin === "Son or daughter" && age != null && age < 30) return null;
  if (kin === "Husband" || kin === "Wife" || !FAMILY_HISTORY.test(text)) return kin;
  const childsOwn = kin === "Parent" && age != null && age < 13;
  const elderlysOwn = kin === "Son or daughter" && age != null && age >= 50 && !PAST.test(text);
  return childsOwn || elderlysOwn ? kin : null;
}

type Scores = {
  doctor: number;
  side: number;
  first: number;
  third: number;
  kin: Kin | null;
  question: boolean;
};

function scores(text: string, ctx: SpeakerContext, lang: string): Scores {
  const t = text.normalize("NFC").trim();
  const question = asks(t);
  const child = ctx.patientAgeYears != null && ctx.patientAgeYears < 13;
  const clinical = Math.min(3, (t.match(CLINICAL)?.length ?? 0) + (READING.test(t) ? 1 : 0));
  const hindi = HINDI_WORD.test(t);
  const tamil = (lang.startsWith("ta") || TAMIL_WORD.test(t)) && !hindi;
  const vocative = VOCATIVE.test(t);
  const instructed = EN_COMMAND.test(t) || INSTRUCTION.test(t) || (tamil && UNGA.test(t));
  // "Doctor, koi dawai dijiye" asks the doctor for something: a request, not an instruction.
  const request = REQUEST.test(t) || (vocative && instructed);
  const exam = question && EXAM_CLAUSE.test(t) ? 2 : 0;
  const doctor = (question ? 3 : 0) + exam + (instructed && !request ? 4 : 0) + clinical;
  const future = (hindi || lang.startsWith("hi")) && !tamil && HINDI_FUTURE.test(t);
  const first = FIRST_PERSON.test(t) || future ? 3 : ME.test(t) ? 1 : 0;
  const kin = question ? null : relation(t, ctx.patientAgeYears);
  // A question about "her" or "your daughter" is the doctor's: only plain talk counts for a companion.
  const thirdSaid =
    THIRD_PERSON.test(t) ||
    (lang.startsWith("bn") && THIRD_PERSON_BN.test(t)) ||
    ((child || kin !== null) && THIRD_PERSON_WEAK.test(t));
  const third = !question && thirdSaid ? (child ? 3 : 2) : 0;
  const side =
    (vocative ? 4 : 0) +
    (request ? 3 : 0) +
    (ACK.test(t) ? 3 : 0) +
    (PATIENT_ASKS.test(t) ? 3 : 0) +
    (ANSWER_START.test(t) ? 2 : 0) +
    (kin ? 4 : 0) +
    first +
    third;
  return { doctor, side, first, third, kin, question };
}

function decide(s: Scores, ctx: SpeakerContext): { speaker: Role; label: string | null } {
  const infant = ctx.patientAgeYears != null && ctx.patientAgeYears < 3;
  if (s.doctor >= 3 && s.doctor > s.side) return { speaker: "doctor", label: null };
  // Nothing to go on: the old rule. A baby cannot tell her own story, so it is someone with her.
  if (s.side === 0) return { speaker: s.question ? "doctor" : infant ? "companion" : "patient", label: null };
  const companion = s.kin !== null || s.third > s.first || (infant && s.first === 0);
  return companion ? { speaker: "companion", label: s.kin } : { speaker: "patient", label: null };
}

/** The likely speaker of one utterance, and a companion's relation when she says it. */
function guessRole(
  text: string,
  ctx: SpeakerContext = {},
  lang = "",
): { speaker: Role; label: string | null } {
  return decide(scores(text, ctx, lang), ctx);
}

// ---------------------------------------------------------------- splitting a line

type Tok = { w: string; start: number; end: number };
const YES_W = set(YES);
const NO_W = set(NO);
const NUM_W = set(
  [
    "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|half|couple|few",
    "ek|do|teen|tin|char|chaar|paanch|panch|chhe|che|saat|aath|nau|das|pandrah|bees|dedh|dhai",
    "onnu|ondru|rendu|irandu|moonu|munu|moondru|naalu|nalu|anju|aaru|ezhu|ettu|onbadhu|pathu",
    "ondu|eradu|mooru|nalku|aidu|elu|entu|ombattu|hattu|okati|moodu|naalugu|edu|enimidi|tommidi|padi",
    "एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ|दस|ஒன்னு|ஒன்று|ரெண்டு|இரண்டு|மூணு|மூன்று|நாலு|நான்கு|அஞ்சு|ஐந்து|ஆறு|ஏழு|எட்டு|பத்து",
    "ಒಂದು|ಎರಡು|ಮೂರು|ನಾಲ್ಕು|ಐದು|ಆರು|ಏಳು|ಎಂಟು|ಹತ್ತು|ఒకటి|రెండు|మూడు|నాలుగు|ఐదు|ఆరు|ఏడు|పది",
  ].join("|"),
);
const TIME_W = set(
  "yesterday|today|tonight|morning|evening|night|kal|parso|parson|aaj|subah|raat|shaam|nethu|nethiku|netru|indru|innaiku|innikku|kaalaila|ninne|monne|ivattu|nenne|कल|परसों|आज|सुबह|रात|நேத்து|நேற்று|இன்னைக்கு|ನಿನ್ನೆ|ಇವತ್ತು|నిన్న|ఈరోజు",
);
const FILLER_W = set(
  "since|from|for|about|around|almost|nearly|approx|approximately|like|just|only|past|last|sirf|bas|lagbhag|kareeb",
);
const UNIT =
  /^(?:day|week|month|year|hour|hr|min|time|din|hafta|hafte|mahin|saal|ghant|baar|naal|vaaram|vaara|maasam|masam|varusham|varsham|varsha|dina|tingal|roju|rojul|vaaral|nelal|samvatsar|tablet|goli|litre|liter|glass|cup|bottle|packet|cigarette|kg|kilo|thadava|sarlu|mani|ganta|gante|दिन|हफ्त|हफ़्त|महीन|साल|घंट|बार|நாள|வார|மாச|மாத|வருஷ|மணி|ದಿನ|ವಾರ|ತಿಂಗಳ|ವರ್ಷ|రోజ|వార|నెల|సంవత్సర|గంట|দিন|সপ্তাহ|মাস|বছর)/iu;
/** Words that ask "how many / how long / when", so a number after them is the answer. */
const QTY_W = set(
  "kitne|kitna|kitni|kab|evlo|evvalavu|ethana|ethanai|eppo|eppa|eshtu|estu|yaavaga|yavaga|enni|entha|eppudu|eppati|kobe|koto|kadhi|kiti|when|कितने|कितना|कितनी|कब|எத்தனை|எவ்வளவு|எப்போ|எப்போது|எப்ப|ಎಷ್ಟು|ಯಾವಾಗ|ఎన్ని|ఎంత|ఎప్పుడు|ఎప్పటి|কত|কখন|किती|कधी",
);
/** Words that end a question ("kya hua", "sugar irukka"), so what follows can be the reply. */
const Q_FINAL = set(
  "hai|hain|ho|hua|hui|tha|thi|the|kya|irukka|irukkaa|iruka|unda|undaa|ideya|idya|happened|aachu|ayitu|aindi|problem|है|हैं|हो|हुआ|हुई|था|थी|थे|क्या",
);
/** After "nahi", these keep it inside the question: "kya dawai nahi li". */
const VERBISH = set(
  "hai|hain|ho|hua|hui|hue|li|liya|lee|kiya|ki|kha|khaya|khayi|khate|khaate|hota|hoti|hote|tha|thi|the|raha|rahi|rahe|lagta|lagti|aaya|aayi|gaya|gayi|है|हैं|हो|हुआ|हुई|ली|लिया|किया|खाया|होता|होती|था|थी|थे|रहा|रही|रहे",
);
/** Words a reply about oneself or the patient starts with. */
const PERSON_OPEN = set(
  "i|i'm|im|i've|ive|my|mujhe|mujhko|muje|meko|mera|meri|mere|मुझे|मुझको|मेरा|मेरी|मेरे|मैं|enakku|enaku|naan|ennoda|enoda|எனக்கு|நான்|என்னோட|nanage|nange|naanu|ನನಗೆ|ನಾನು|naaku|nenu|నాకు|నేను|ami|amar|আমি|আমার|mala|मला|माझा|माझी|she|he|usko|unko|isko|avalukku|avanukku|aval|avan|avalige|avanige|atanu|aame|அவளுக்கு|அவனுக்கு|ಅವಳಿಗೆ|ಅವನಿಗೆ|అతను|ఆమె|उसको|उसे|उनको|इसको",
);
/** "does it hurt when I press here": what follows these words stays in the question. */
const SUBORDINATE_W = set("when|whenever|if|while|after|before|because|until|till|where|jab|agar");
const AUX_W = set("can|could|should|shall|will|would|may|might|must|do|did|does|am|have|has|had|was|were");
const KNOW_W = set("know|sure|remember|tell|told|asked|ask|wonder|explain|understand|idea|see|show");
const EN_PREP_W = set(
  "in|of|for|since|from|about|after|before|than|and|or|with|to|at|the|a|an|last|every|per",
);
const QOPEN1_W = set("any|how|what|which|why");
const QOPEN2_W = set(
  "do you|did you|are you|have you|is there|is it|has it|does it|can you|since when|how many|how long|how much|what about|any other|anything else|aur kya",
);
const DOCTOR_TITLE_W = set("sahab|saab|sahib|sir|ji|madam|garu|avare");
const ACK_W = set("ok|okay|sari|seri|sare|theek|thik|accha|achha|acha");
const THANKS_W = set("thank|thanks|dhanyavaad|dhanyavad|nandri|dhanyavadagalu|dhanyavaadalu");

function tokens(text: string, from: number, to: number): Tok[] {
  return [...text.slice(from, to).matchAll(/\S+/gu)].map((m) => ({
    w: m[0]
      .normalize("NFC")
      .toLowerCase()
      .replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}']+$/gu, ""),
    start: from + m.index,
    end: from + m.index + m[0].length,
  }));
}

/** A number or time that answers "how many days" / "since when": "three days", "teen din se", "kal se". */
function amountAt(toks: Tok[], i: number): boolean {
  let j = i;
  if (FILLER_W.has(toks[j]!.w) && toks[j + 1]) j++;
  const w = toks[j]!.w;
  if (TIME_W.has(w)) return true;
  if (!/^\d+(?:[.,]\d+)?$/.test(w) && !NUM_W.has(w)) return false;
  const next = toks[j + 1]?.w;
  return next === undefined || UNIT.test(next);
}

function asksQuantity(prefix: Tok[]): boolean {
  return prefix.some(
    (t, k) =>
      QTY_W.has(t.w) ||
      (t.w === "how" && /^(?:many|long|much|old|often)$/.test(prefix[k + 1]?.w ?? "")) ||
      (t.w === "since" && prefix[k + 1]?.w === "when"),
  );
}

/** Does a new voice start at token i, given the utterance so far began at token `from`? */
function startsVoice(text: string, toks: Tok[], from: number, i: number): boolean {
  const prefix = toks.slice(from, i);
  const said = text.slice(prefix[0]!.start, prefix.at(-1)!.end);
  const { w } = toks[i]!;
  const next = toks[i + 1]?.w;
  const last = prefix.at(-1)!.w;
  if (asks(said)) {
    if (prefix.length < 2) return false;
    // "any cough no", "kya bukhar hai haan", "sugar irukka illa"; not "kya dawai nahi li".
    const reply = w === "ji" && next ? next : w;
    const after = w === "ji" ? toks[i + 2]?.w : next;
    if (YES_W.has(reply)) return true;
    if (NO_W.has(reply)) return Q_FINAL.has(last) || after === undefined || !VERBISH.has(after);
    // "how many days fever three days", "kitne din se bukhar hai teen din se", "evlo naal fever moonu naal".
    if (asksQuantity(prefix) && !EN_PREP_W.has(last) && amountAt(toks, i)) return true;
    // "kya hua mujhe bukhar hai", "what happened I have fever"; not "what should I eat".
    const opensClause = AUX_W.has(last) || SUBORDINATE_W.has(last);
    if (PERSON_OPEN.has(w) && (prefix.length >= 3 || Q_FINAL.has(last)) && !opensClause) return true;
    return w === "doctor" && next !== undefined && DOCTOR_TITLE_W.has(next) && i + 2 < toks.length;
  }
  // An answer, then the next question: "three days any cough". Not "I don't know how it started".
  const ends = UNIT.test(last) || YES_W.has(last) || NO_W.has(last) || NUM_W.has(last) || TIME_W.has(last);
  // A Hindi "bukhar hai kitne din se" is not cut before "kitne": it is one doctor's question, and only the
  // answer after it ("teen din se") is split off, above.
  const opens = (next && QOPEN2_W.has(`${w} ${next}`) && !KNOW_W.has(last)) || (QOPEN1_W.has(w) && ends);
  if (opens) return asks(text.slice(toks[i]!.start, toks.at(-1)!.end));
  // Advice, then the patient's "ok doctor" or "thank you".
  const ack =
    THANKS_W.has(w) ||
    (ACK_W.has(w) && /^(?:doctor|dr|sir|madam)$/.test(next ?? "")) ||
    (ACK_W.has(w) && next === "hai" && /^(?:doctor|dr|sir|madam)$/.test(toks[i + 2]?.w ?? ""));
  return ack && prefix.length >= 2 && toks.length - i <= 4 && guessRole(said).speaker === "doctor";
}

type Span = { start: number; end: number };

/** Sentence ends: ". ", "? ", "! ", "। " (not "Dr. " or "Tab. "). */
function sentences(text: string): Span[] {
  const out: Span[] = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?？।॥]+\s+/gu)) {
    const end = m.index + m[0].trimEnd().length;
    if (/(?:^|\s)(?:dr|mr|mrs|ms|st|tab|cap|inj|syp|syr|vs|etc|approx)\.$/i.test(text.slice(start, end)))
      continue;
    out.push({ start, end });
    start = m.index + m[0].length;
  }
  if (start < text.length) out.push({ start, end: text.length });
  return out;
}

function spans(text: string): Span[] {
  if (isCommand(text)) return [{ start: 0, end: text.length }];
  return sentences(text).flatMap((s): Span[] => {
    const piece = text.slice(s.start, s.end);
    const toks = tokens(text, s.start, s.end);
    // A whole question ("…?") and a command are kept as they are.
    if (!toks.length || QUESTION_MARK.test(piece) || isCommand(piece)) return toks.length ? [s] : [];
    const out: Span[] = [];
    let from = 0;
    for (let i = 1; i < toks.length; i++) {
      if (!startsVoice(text, toks, from, i)) continue;
      out.push({ start: toks[from]!.start, end: toks[i - 1]!.end });
      from = i;
    }
    out.push({ start: toks[from]!.start, end: toks.at(-1)!.end });
    return out;
  });
}

/** Where an untagged line plausibly changes voice: its parts, as said. A "Dictora …" command is one part. */
export function splitUtterances(text: string): string[] {
  return spans(text.trim()).map((s) => text.trim().slice(s.start, s.end));
}

/**
 * An untagged line, split where the voice changes and each part given its likely speaker. Parts next to
 * each other with the same speaker are joined again, so a one-voice line stays one utterance. A line with
 * the speech service's English is not split (the English cannot be cut to match); both texts are read.
 */
export function attributeLine(
  line: string,
  ctx: SpeakerContext = {},
  opts: { lang?: string; english?: string } = {},
): Utterance[] {
  const text = line.trim();
  const lang = opts.lang ?? "";
  if (!text) return [];
  if (opts.english) {
    const a = scores(text, ctx, lang);
    const b = scores(opts.english, ctx, "en-IN");
    const s: Scores = {
      doctor: Math.max(a.doctor, b.doctor),
      side: Math.max(a.side, b.side),
      first: Math.max(a.first, b.first),
      third: Math.max(a.third, b.third),
      kin: a.kin ?? b.kin,
      question: a.question || b.question,
    };
    return [{ text, ...decide(s, ctx) }];
  }
  const parts = spans(text).map((s) => {
    const said = text.slice(s.start, s.end);
    return { ...s, command: isCommand(said), ...guessRole(said, ctx, lang) };
  });
  const merged: typeof parts = [];
  for (const p of parts) {
    const prev = merged.at(-1);
    if (prev && !prev.command && !p.command && prev.speaker === p.speaker && prev.label === p.label) {
      prev.end = p.end;
    } else merged.push({ ...p });
  }
  return merged.map((p) => ({ text: text.slice(p.start, p.end), speaker: p.speaker, label: p.label }));
}
