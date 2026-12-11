import type { Feeling, FeelingAsk } from "../schemas/patient.ts";
import { normalizeForRules, phraseRe } from "./phrases.ts";

/**
 * Her daily feeling (CH-12.R7): "How is your knee today? Better, same or worse?", answered by voice or a
 * tap, in any of the 7 languages. Pure functions.
 */

const r = String.raw;

/** "Not worse", "no change": the same. Checked first, so "not worse" is not read as worse. */
const SAME_FIRST = phraseRe(
  [r`not\s*worse`, r`no\s*worse`, r`no\s*change`, r`not\s*(?:much\s*)?different`],
  [r`बदलाव\s*नहीं`, r`மாற்றம்\s*இல்ல`, r`మార్పు\s*లేదు`, r`ಬದಲಾವಣೆ\s*ಇಲ್ಲ`, r`পরিবর্তন\s*নেই`, r`फरक\s*नाही`],
);
const WORSE = phraseRe(
  [
    r`worse`,
    r`not\s*(?:good|better|well)`,
    r`(?:theek|thik|accha|achha)\s*nahi`,
    r`nalla\s*illa`,
    r`more\s*pain`,
    r`(?:pain|swelling)\s*(?:is\s*)?(?:more|increas)`,
    r`bad(?![a-z])`,
    r`badtar|kharab|bura`,
    r`(?:zyada|jyada)\s*(?:dard|kharab)`,
    r`mosam|mosama|koodiruk|adhigama\s*valik`,
    r`adhvanna|bagoledu|ekkuva\s*(?:ayyindi|noppi)`,
    r`hechhagide|ketta`,
    r`kharap|bereche`,
    r`vait|vadhal`,
  ],
  [
    r`(?:ठीक|अच्छा|अच्छी)\s*नहीं`,
    r`நல்லா\s*இல்ல|ಚೆನ್ನಾಗಿಲ್ಲ|ভালো\s*(?:নেই|না)|बरं\s*नाही|बरे\s*नाही`,
    r`बदतर|ख़राब|खराब|बुरा|(?:ज़्यादा|ज्यादा)\s*(?:दर्द|खराब)|बढ़\s*ग|बढ\s*ग`,
    r`वाईट|वाढल|जास्त\s*(?:दुख|त्रास)`,
    r`খারাপ|বেড়েছে|বেশি\s*ব্যথা`,
    r`ಹೆಚ್ಚಾಗಿದೆ|ಕೆಟ್ಟ|ಜಾಸ್ತಿ\s*ನೋವು`,
    r`ఎక్కువ\s*(?:అయింది|అయ్యింది|నొప్పి)|అధ్వాన్న|బాగోలేదు|బాగాలేదు`,
    r`மோசம|அதிகமா\s*(?:வலி|இருக்கு)|கூடிருக்கு|கூடியிருக்கு|கூடிடுச்சு`,
  ],
);
const SAME = phraseRe(
  [
    r`same`,
    r`as\s*before`,
    r`unchanged`,
    r`(?:vaisa|waisa|vaise|waise)\s*hi`,
    r`pehle\s*jaisa`,
    r`athe\s*(?:mathiri|maari)|appadiye`,
    r`alage|ade\s*vidhanga`,
    r`hageye|ade\s*reeti`,
    r`ekoi|ager\s*moto`,
    r`tasach|sarkha`,
  ],
  [
    r`वैसा\s*ही|वैसे\s*ही|पहले\s*जैसा`,
    r`तसंच|तसेच|सारखं|पहिल्यासारखं`,
    r`একই|আগের\s*মতো`,
    r`ಹಾಗೆಯೇ|ಅದೇ\s*ರೀತಿ`,
    r`అలాగే|అదే\s*విధంగా`,
    r`அதே\s*(?:மாதிரி|போல)|அப்படியே`,
  ],
);
const BETTER = phraseRe(
  [
    r`better`,
    r`good(?![a-z])`,
    r`fine(?![a-z])`,
    r`improv`,
    r`less\s*pain`,
    r`great`,
    r`well(?![a-z])`,
    r`behtar|accha|achha|theek|thik|aaram`,
    r`paravayilla|nalla|kuranjiruk|kurainjiruk`,
    r`baa?gundi|merugu|taggindi`,
    r`chennagide|uttama|kadime\s*aagide|paravagilla`,
    r`bhalo|valo`,
    r`bara|bare|changla|kami\s*zal`,
  ],
  [
    r`बेहतर|अच्छा|अच्छी|ठीक|आराम|कम\s*(?:है|हो\s*ग|दर्द)`,
    r`बरं|बरे|चांगल|कमी\s*झाल`,
    r`ভালো|ভাল|কম\s*(?:আছে|হয়েছে)`,
    r`ಚೆನ್ನಾಗಿದೆ|ಉತ್ತಮ|ಕಡಿಮೆ\s*ಆಗಿದೆ|ಪರವಾಗಿಲ್ಲ`,
    r`బాగుంది|మెరుగ|తగ్గింది`,
    r`பரவாயில்ல|நல்லா|நன்றாக|குறைஞ்சிருக்கு|குறைந்துள்ளது|குறைஞ்சிடுச்சு|பெட்டர்`,
  ],
);

/** Better, same or worse, from what she said or typed; null when it says none of these. */
export function parseFeeling(text: string): Feeling | null {
  const t = normalizeForRules(text);
  if (!t) return null;
  if (SAME_FIRST.test(t)) return "same";
  if (WORSE.test(t)) return "worse";
  if (SAME.test(t)) return "same";
  if (BETTER.test(t)) return "better";
  return null;
}

const KNEE = phraseRe([r`knee`, r`tkr`], ["घुटन", "गुडघ", "முழங்கால்", "మోకాలు", "మోకాళ్ల", "ಮೊಣಕಾಲು", "হাঁটু"]);
const HIP = phraseRe([r`hip(?![a-z])`, r`thr(?![a-z])`], ["कूल्ह", "இடுப்பு", "తుంటి", "ಸೊಂಟ", "নিতম্ব", "कंबर"]);

/** Which body part the daily question names, from her record's diagnoses, procedures and referrals. */
export function feelingAskFrom(texts: readonly string[]): FeelingAsk {
  const t = normalizeForRules(texts.join(" | "));
  if (KNEE.test(t)) return "knee";
  if (HIP.test(t)) return "hip";
  return "general";
}
