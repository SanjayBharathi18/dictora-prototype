import type { Intent, LlmIntent } from "../schemas/patient.ts";
import { normalizeForRules, phraseRe } from "./phrases.ts";
import { classOf, hasMedicine, medicineTerms, rxMatches, type MedicineTerms } from "./drug-classes.ts";
import { topicForClass, topicIn, type TopicId } from "./topics.ts";

/**
 * What kind of question it is (CH-12.R2, platform.md §4.2), by rules, after the emergency rules found
 * nothing. The LLM, when there is a key, may add its own reading; `mergeIntent` never lowers `treatment`.
 *
 *   treatment: a change, a permission, a new symptom ("can I take my old pain tablet?", "I missed a dose",
 *              "my knee is swollen"). Never answered: it goes to her doctor.
 *   record:    what her record says ("when do I take the blood thinner?", "next visit?", "what is apixaban?"
 *              when apixaban is hers).
 *   education: a general topic ("what is DVT?"). Asked each time before any search.
 *   other:     anything else.
 *
 * Every language's cues run on every question; typed Hinglish and Tanglish work like the scripts.
 */

export type AskIntent = Exclude<Intent, "emergency">;
export type IntentReason =
  "change" | "permission" | "symptom" | "record" | "medicine" | "education" | "topic" | "none";

export type IntentResult = {
  intent: AskIntent;
  reason: IntentReason;
  terms: MedicineTerms;
  /** A saved topic for an education question, when the words name one. */
  topic: TopicId | null;
};

const r = String.raw;

/** Stop, skip, change, double, missed, combine, instead, side effects, alcohol. */
const CHANGE = phraseRe(
  [
    r`stop(?:ped|ping|s)?(?![a-z])`,
    r`skip`,
    r`quit`,
    r`double`,
    r`miss(?:ed)?\s*(?:a\s*|my\s*|the\s*|one\s*)?(?:dose|tablet|pill)`,
    r`forgot\s*(?:to\s*take|my|the|a)`,
    r`instead\s*of`,
    r`together\s*with`,
    r`along\s*with`,
    r`(?:mix|combine)`,
    r`side\s*effects?`,
    r`reduce`,
    r`increase`,
    r`extra\s*(?:dose|tablet|pill)`,
    r`(?:change|switch)\s*(?:the\s*|my\s*|to\s*|it\s*|this\s*)?(?:dose|dosage|tablets?|medicines?|time|timing|brand)`,
    r`switch\s*to`,
    r`(?:alcohol|beer|whisky|wine)`,
    r`overdose`,
    r`band\s*kar`,
    r`chh?od(?:\s*(?:du|doon|dun|de|sakti|sakta|na))`,
    r`do\s*goli`,
    r`bh(?:oo|u)l\s*ga(?:yi|i|ya|e)`,
    r`sa+th\s*(?:me|mein)`,
    r`ki\s*jagah`,
    r`kam\s*kar`,
    r`(?:zyada|jyada)\s*(?:le|kha)`,
    r`(?:sharab|daaru|daru)`,
    r`niruth`,
    r`vittu(?:d|v)`,
    r`mar(?:a|e)n(?:th|dh|d)u`,
    r`serthu`,
    r`(?:bathila|padhila|badhila)`,
    r`(?:k|g)(?:o|u)raik`,
    r`(?:k|g)(?:o|u)raich`,
    r`rendu\s*(?:mathirai|maathirai)`,
    r`aape(?:ya|sey|sa)`,
    r`maane(?:ya|sey)`,
    r`marchipoy`,
    r`kalipi`,
    r`badulu`,
    r`tagginch`,
    r`nillis`,
    r`bid(?:a)?bahud`,
    r`maret`,
    r`badalu`,
    r`kadime\s*maad`,
    r`bondho\s*kor`,
    r`chh?ere\s*di`,
    r`bhule\s*ge`,
    r`ek\s*sathe`,
    r`eksathe`,
    r`bodole`,
    r`komiye`,
    r`sodu`,
    r`visarl`,
    r`sobat`,
    r`aivaji`,
    r`kami\s*kar`,
  ],
  [
    r`बंद\s*कर`,
    r`छोड़|छोड`,
    r`दो\s*गोली`,
    r`भूल\s*ग`,
    r`साथ\s*(?:में|मे)`,
    r`की\s*जगह`,
    r`कम\s*कर`,
    r`(?:ज़्यादा|ज्यादा)\s*(?:ले|खा)`,
    r`साइड\s*इफ़ेक्ट|साइड\s*इफेक्ट|दुष्प्रभाव`,
    r`शराब|दारू`,
    r`सोडू|सोडून\s*देऊ`,
    r`विसरल`,
    r`सोबत`,
    r`ऐवजी`,
    r`कमी\s*कर`,
    r`दुष्परिणाम`,
    r`বন্ধ\s*কর`,
    r`ছেড়ে\s*দ`,
    r`ভুলে\s*গে`,
    r`একসাথে|একসঙ্গে`,
    r`বদলে`,
    r`কমিয়ে`,
    r`পার্শ্বপ্রতিক্রিয়া|সাইড\s*এফেক্ট`,
    r`মদ(?![ঀ-৿])`,
    r`ನಿಲ್ಲಿಸ`,
    r`ಬಿಡಬಹುದ`,
    r`ಮರೆತ`,
    r`ಜೊತೆ(?:ಗೆ|ಯಲ್ಲಿ)?\s*(?:ಸೇರಿಸಿ|ತೆಗೆದು)`,
    r`ಬದಲು|ಬದಲಿಗೆ`,
    r`ಕಡಿಮೆ\s*ಮಾಡ`,
    r`ಅಡ್ಡ\s*ಪರಿಣಾಮ|ಸೈಡ್\s*ಎಫೆಕ್ಟ್`,
    r`ಮದ್ಯ`,
    r`ఆపేయ|ఆపవచ్చ|ఆపొచ్చ`,
    r`మానేయ|మానెయ్య`,
    r`మర్చిపోయ`,
    r`కలిపి`,
    r`బదులు`,
    r`తగ్గించ`,
    r`సైడ్\s*ఎఫెక్ట్|దుష్ప్రభావ`,
    r`మద్యం`,
    r`நிறுத்த`,
    r`விட்டுட|விட்டுவிட|விட்டுற`,
    r`மறந்துட்ட|மறந்து\s*போ|மறந்துவிட`,
    r`சேர்த்து`,
    r`பதிலா`,
    r`குறைச்சு|குறைக்க|கம்மி\s*பண்ண`,
    r`அதிகமா\s*(?:சாப்பிட|போட)`,
    r`பக்க\s*விளைவு|சைடு\s*எஃபெக்ட்|சைட்\s*எஃபெக்ட்`,
    r`(?:ரெண்டு|இரண்டு)\s*மாத்திரை`,
    r`மது(?![஀-௿])|மதுபான|சாராயம்|பீர்|விஸ்கி`,
  ],
);

/** "Can I / may I / is it OK to" take, eat, have; Indian-language permission forms. */
const PERMISSION = phraseRe(
  [
    r`(?:can|could|may|shall)\s*(?:i|she|he|amma|mother|father|we|my\s*\w+)\s*(?:still\s*|also\s*|now\s*|safely\s*)?(?:take|eat|have|use|drink|start|continue|resume|apply|give|skip|stop|change|reduce|increase|walk|bathe|travel)`,
    r`is\s*it\s*(?:ok|okay|safe|fine|alright|all\s*right|good|bad|harmful)\s*(?:to|if|for)`,
    r`(?:ok|okay|safe)\s*to\s*(?:take|eat|have)`,
    r`(?:le|kha|pee|pi)\s*(?:sakti|sakta|sakte|saku|sakoon|sakun|lu|loon|lun)(?![a-z])`,
    r`chale?g(?:a|i)(?![a-z])`,
    r`(?:saapida|sapida|saapda|edukka|edu(?:th|t)hukka|poda|kudikka|thodara)lama`,
    r`(?:vesuko|vesko|teesuko|thina|tina|taaga|vaada)(?:vacha|vachaa|vachha|vachuna|ocha)`,
    r`(?:tegedukolla|tagolla|thinna|tinna|kudiya)bahud`,
    r`(?:khete|nite)\s*(?:pari|parbo)`,
    r`khawa\s*(?:jabe|jay)`,
    r`(?:gheu|khau|piu)\s*(?:shakte|shakto|ka)(?![a-z])`,
    r`chalel`,
  ],
  [
    r`(?:ले|खा|पी)\s*(?:सकती|सकता|सकते|सकूँ|सकूं|लूँ|लूं)`,
    r`लेना\s*(?:ठीक|सही)`,
    r`चलेगा|चलेगी`,
    r`(?:சாப்பிட|எடுக்க|எடுத்துக்க|போட|போட்டுக்க|குடிக்க|தொடர|பயன்படுத்த|சாப்பிட்டுக்க)லாமா`,
    r`(?:వేసుకో|తీసుకో|తిన|తాగ|వాడ)(?:వచ్చా|వచ్చునా|ొచ్చా)`,
    r`(?:ತೆಗೆದುಕೊಳ್ಳ|ತಗೊಳ್ಳ|ತಿನ್ನ|ಕುಡಿಯ|ಬಳಸ)ಬಹುದ`,
    r`(?:খেতে|নিতে|লাগাতে)\s*পার(?:ি|বো|ব|বেন)`,
    r`খাওয়া\s*(?:যাবে|যায়)`,
    r`(?:घेऊ|खाऊ|पिऊ)\s*(?:शकते|शकतो|शकतात|का)`,
    r`घेतल(?:ी|ं|े)\s*तर\s*चालेल`,
    r`चालेल`,
  ],
);

/**
 * "Should I take / eat …": asking for advice, unless the question is about when or how (a record question:
 * "how long should I take the blood thinner?", "when should I take paracetamol?").
 */
const SHOULD = phraseRe([
  r`should\s*(?:i|she|he|we)\s*(?:still\s*|also\s*)?(?:take|eat|have|use|drink|start|continue|resume|give)`,
]);

/** A new symptom, or "is it normal": the doctor should hear it. */
const SYMPTOM = phraseRe(
  [
    r`swollen|swelling|swell`,
    r`fever`,
    r`vomit`,
    r`rash`,
    r`itch`,
    r`dizz|giddy|giddiness`,
    r`headache`,
    r`(?:pain|ache|aching)\s*(?:in|at|on|near|around)`,
    r`hurts|hurting|painful`,
    r`bleed`,
    r`burning`,
    r`loose\s*motion|diarr`,
    r`constipat`,
    r`cough`,
    r`(?:feel|feeling)\s*(?:weak|tired|sick|unwell|low)`,
    r`weakness`,
    r`numb|tingl`,
    r`nause`,
    r`(?:cant|cannot)\s*sleep|not\s*sleeping|sleepless`,
    r`is\s*(?:it|this)\s*normal`,
    r`normal\s*(?:to|that|after)`,
    r`sujan|bukhar|ulti|khujli|chakkar|jalan|dast|kabz|khansi|kamzori|neend\s*nahi`,
    r`dard\s*(?:ho|hai|horaha|rehta)`,
    r`veekk|veeng|kaa?ichal|kaychal|vaa?nthi|arippu|thalai\s*suth|valikuth|valikudh|erichal|irumal|sorv`,
    r`vaapu|jwaram|daggu|durada|neerasam|noppi\s*ga`,
    r`oota|jwara|turike|kemmu|sustu|novagut`,
    r`fola|chulkani|kashi|durbol`,
    r`taap|khaj|julab|khokla|ashakt`,
  ],
  [
    r`सूजन|सूज\s*(?:गया|गई|आ)|बुखार|उल्टी|खुजली|चक्कर|दर्द\s*(?:हो|है|रह)|जलन|दस्त|कब्ज़|कब्ज|खांसी|खाँसी|कमज़ोरी|कमजोरी|नींद\s*नहीं|नॉर्मल\s*है`,
    r`सूज|ताप|उलटी|खाज|दुखत|जळजळ|जुलाब|खोकला|अशक्त|झोप\s*येत\s*नाही`,
    r`ফোলা|ফুলে|জ্বর|বমি|চুলকানি|মাথা\s*ঘোর|ব্যথা\s*(?:করছে|হচ্ছে)|জ্বালা|পাতলা\s*পায়খানা|কাশি|দুর্বল|ঘুম\s*হচ্ছে\s*না`,
    r`ಊತ|ಊದಿಕೊಂಡ|ಜ್ವರ|ವಾಂತಿ|ತುರಿಕೆ|ತಲೆ\s*ಸುತ್ತು|ನೋವಾಗುತ್ತಿದೆ|ನೋವು\s*ಇದೆ|ಉರಿ|ಭೇದಿ|ಕೆಮ್ಮು|ಸುಸ್ತು|ನಿದ್ದೆ\s*ಬರ`,
    r`వాపు|వాచింది|జ్వరం|వాంతి|దురద|కళ్ళు\s*తిరుగు|నొప్పిగా|నొప్పి\s*ఉంది|మంట|విరేచనాలు|దగ్గు|నీరసం|నిద్ర\s*రావట్లేదు|నిద్ర\s*పట్టట్లేదు`,
    r`வீக்க|வீங்கி|காய்ச்சல்|வாந்தி|அரிப்பு|தலை\s*சுத்து|தலைசுற்ற|வலிக்குது|வலிக்கிறது|வலி\s*இருக்கு|எரிச்சல்|வயிற்றுப்போக்கு|பேதி|மலச்சிக்கல்|இருமல்|சோர்வ|தூக்கம்\s*வரல|தூக்கம்\s*வரவில்லை|நார்மலா`,
  ],
);

/** When, how many, how, which tablet, what the doctor said, next visit, before or after food, reports. */
const RECORD = phraseRe(
  [
    r`when(?![a-z])`,
    r`what\s*time`,
    r`how\s*(?:many|much|long|often|to\s*take|do\s*i\s*take|should\s*i\s*take)`,
    r`which\s*(?:tablets?|medicines?|pills?|one)`,
    r`what\s*(?:did|does)\s*(?:the\s*|my\s*)?doctor\s*(?:say|tell|write|advise|said)`,
    r`doctor\s*(?:said|told|advised|wrote)`,
    r`next\s*(?:visit|appointment|check\s*up|checkup|follow\s*up|review|date)`,
    r`follow\s*up`,
    r`come\s*back`,
    r`before\s*(?:or\s*after\s*)?(?:food|meals?|eating|breakfast|dinner|lunch)`,
    r`after\s*(?:food|meals?|eating|breakfast|dinner|lunch)`,
    r`empty\s*stomach`,
    r`(?:my|the)\s*(?:dose|dosage)`,
    r`my\s*(?:tablets|medicines|prescription|medication|reports?|results?)`,
    r`(?:x\s*ray|xray|hba1c|a1c|report|result|test)\s*(?:say|said|show|result)`,
    r`morning\s*or\s*(?:night|evening)`,
    r`kab(?![a-z])`,
    r`kitne\s*(?:baje|din)|kitni\s*(?:baar|bar|goli)`,
    r`kaise\s*(?:le|lu|leni|lena)`,
    r`kaun\s*si\s*(?:goli|dawa|dawai)`,
    r`doctor\s*ne\s*(?:kya|kaha|bola)`,
    r`agli\s*(?:baar|bar|visit|mulakat)`,
    r`khane\s*(?:se|ke)\s*(?:pehle|pahle|baad)`,
    r`(?:epo|eppo|eppa|eppadi|ethana|ethanai|evvalavu)(?![a-z])`,
    r`entha\s*mathirai|doctor\s*enna|adutha\s*(?:murai|visit|thadava)`,
    r`eppudu|malli\s*eppudu|doctor\s*emi`,
    r`yavaga|yava\s*maatre|doctor\s*enu|mundina\s*(?:bheti|sala)`,
    r`kokhon|kotodin|kivabe|kon\s*oshudh|daktar\s*ki|porer\s*bar`,
    r`kadhi(?![a-z])|konti\s*goli|pudhchi\s*bhet`,
  ],
  [
    r`कब`,
    r`कितने\s*(?:बजे|दिन)|कितनी\s*(?:बार|गोली)|कितने\s*समय`,
    r`कैसे\s*(?:लें|लूँ|लूं|लेनी|लेना)`,
    r`कौन\s*सी\s*(?:गोली|दवा|दवाई)`,
    r`डॉक्टर\s*ने\s*(?:क्या|कहा|बोला)`,
    r`अगली\s*(?:बार|मुलाकात|विज़िट|विजिट|जांच)`,
    r`खाने\s*(?:से|के)\s*(?:पहले|बाद)`,
    r`रिपोर्ट`,
    r`कधी`,
    r`किती`,
    r`कोणती\s*गोळी`,
    r`डॉक्टरांनी\s*काय`,
    r`पुढची\s*(?:भेट|वेळ|तारीख)`,
    r`जेवणा(?:आधी|पूर्वी|नंतर|च्या\s*(?:आधी|नंतर))`,
    r`কখন`,
    r`কতদিন|কতবার|কত\s*দিন|কটা`,
    r`কীভাবে|কিভাবে`,
    r`কোন\s*ওষুধ`,
    r`ডাক্তার\s*কী`,
    r`পরের\s*(?:বার|ভিজিট|দেখা)`,
    r`খাওয়ার\s*(?:আগে|পরে)`,
    r`রিপোর্ট`,
    r`ಯಾವಾಗ`,
    r`ಎಷ್ಟು`,
    r`ಹೇಗೆ`,
    r`ಯಾವ\s*ಮಾತ್ರೆ`,
    r`ಡಾಕ್ಟರ್\s*ಏನು|ವೈದ್ಯರು\s*ಏನು`,
    r`ಮುಂದಿನ\s*(?:ಭೇಟಿ|ಸಲ|ಬಾರಿ)`,
    r`ಊಟದ\s*(?:ಮೊದಲು|ನಂತರ|ಮುಂಚೆ|ಮುಂಚಿತ)`,
    r`ರಿಪೋರ್ಟ್`,
    r`ఎప్పుడు`,
    r`ఎన్ని`,
    r`ఎంత`,
    r`ఎలా`,
    r`ఏ\s*మాత్ర`,
    r`డాక్టర్\s*(?:ఏమి|ఏం)`,
    r`తదుపరి`,
    r`భోజనా(?:నికి|ం)\s*(?:ముందు|తర్వాత)`,
    r`రిపోర్ట్`,
    r`எப்போ|எப்பொழுது|எப்ப`,
    r`எத்தனை`,
    r`எவ்வளவு`,
    r`எப்படி`,
    r`எந்த\s*(?:மாத்திரை|மருந்து)`,
    r`(?:டாக்டர்|மருத்துவர்)\s*என்ன`,
    r`அடுத்த\s*(?:முறை|வருகை|விசிட்|செக்கப்|தடவை)`,
    r`சாப்பாட்டுக்கு\s*(?:முன்|பின்|அப்புறம்)|சாப்பிட்ட\s*(?:பிறகு|பின்)|சாப்பிடுவதற்கு\s*முன்`,
    r`ரிப்போர்ட்`,
  ],
);

/** What is, what does it mean, tell me about, why. */
const EDUCATION = phraseRe(
  [
    r`what\s*(?:is|are|does|do)(?![a-z])`,
    r`whats(?![a-z])`,
    r`meaning\s*of`,
    r`tell\s*me\s*(?:about|more)`,
    r`explain`,
    r`why\s*(?:do|does|is|are|should|did)`,
    r`what\s*causes`,
    r`information\s*(?:on|about)`,
    r`learn\s*about`,
    r`kya\s*(?:hota|hoti)\s*(?:hai|he)`,
    r`kya\s*(?:hai|he)(?![a-z])`,
    r`matlab`,
    r`ke\s*(?:baare|bare)\s*(?:me|mein)`,
    r`(?:endral|endraal|na|nna|naa)\s*enna`,
    r`patri\s*(?:sol|sollunga)`,
    r`yen(?![a-z])`,
    r`ante\s*(?:emiti|enti|emi)`,
    r`gurinchi\s*cheppa`,
    r`en(?:d)?h?uku(?![a-z])`,
    r`(?:andare|endare)\s*enu`,
    r`bagge\s*hel`,
    r`yake(?![a-z])`,
    r`mane\s*ki`,
    r`somporke\s*bol`,
    r`keno(?![a-z])`,
    r`mhanje\s*kay`,
    r`baddal\s*sang`,
  ],
  [
    r`क्या\s*(?:होता|होती)\s*है`,
    r`क्या\s*है`,
    r`मतलब`,
    r`के\s*बारे\s*में`,
    r`क्यों`,
    r`(?:என்றால்|என்றா|ன்னா|னா)\s*என்ன`,
    r`என்ன\s*(?:அது|இது)`,
    r`பற்றி\s*(?:சொல்|கூறு)`,
    r`ஏன்`,
    r`అంటే\s*(?:ఏమిటి|ఏంటి|ఏమి)`,
    r`గురించి\s*చెప్ప`,
    r`ఎందుకు`,
    r`(?:ಅಂದರೆ|ಎಂದರೆ)\s*ಏನು`,
    r`ಬಗ್ಗೆ\s*ಹೇಳ`,
    r`ಯಾಕೆ|ಏಕೆ`,
    r`মানে\s*(?:কী|কি)`,
    r`কী\s*জিনিস`,
    r`সম্পর্কে\s*বল`,
    r`কেন`,
    r`म्हणजे\s*काय`,
    r`बद्दल\s*सांगा`,
  ],
);

/** Does a medicine she named belong to her (by name, or by a class one of hers is in)? */
const isHers = (terms: MedicineTerms, herMedicines: readonly string[]): boolean =>
  herMedicines.some((m) => rxMatches({ generic: m }, terms));

/**
 * The intent of a question by rules. `herMedicines` (her prescription names, any case) tells "what is
 * apixaban?" (hers: record) from "what is warfarin?" (not hers: education).
 */
export function classifyIntent(text: string, ctx: { herMedicines?: readonly string[] } = {}): IntentResult {
  const t = normalizeForRules(text);
  const terms = medicineTerms(t);
  const result = (intent: AskIntent, reason: IntentReason, topic: TopicId | null = null): IntentResult => ({
    intent,
    reason,
    terms,
    topic,
  });
  if (!t) return result("other", "none");
  if (CHANGE.test(t)) return result("treatment", "change");
  const record = RECORD.test(t);
  if (PERMISSION.test(t) || (SHOULD.test(t) && !record)) return result("treatment", "permission");
  const medicine = hasMedicine(terms);
  if (SYMPTOM.test(t) && !(record && medicine)) return result("treatment", "symptom");
  const education = EDUCATION.test(t);
  const topic = topicIn(t);
  if (education && medicine && isHers(terms, ctx.herMedicines ?? [])) return result("record", "medicine");
  if (record) return result("record", "record");
  if (education && topic) return result("education", "education", topic);
  if (education && medicine) {
    const classes = [...terms.classes, ...terms.names.map(classOf)].filter((c) => c !== null);
    const classTopic = classes.map(topicForClass).find((x) => x !== null) ?? null;
    return result("education", "education", classTopic);
  }
  if (medicine) return result("record", "medicine");
  if (topic) return result("education", "topic", topic);
  return result("other", "none");
}

/**
 * Rules and the LLM together: `treatment` from either side wins, and is never lowered. Otherwise the rules
 * stand, unless they found nothing ("other").
 */
export function mergeIntent(rules: IntentResult, llm: Pick<LlmIntent, "intent"> | null): AskIntent {
  if (rules.intent === "treatment" || llm?.intent === "treatment") return "treatment";
  if (!llm || rules.intent !== "other") return rules.intent;
  return llm.intent;
}
