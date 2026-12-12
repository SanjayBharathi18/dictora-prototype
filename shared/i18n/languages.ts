import type { LangCode } from "../schemas/api.ts";

export const LANGUAGES: { code: LangCode; name: string; native: string; wispr: string }[] = [
  { code: "hi-IN", name: "Hindi", native: "हिन्दी", wispr: "hi" },
  { code: "kn-IN", name: "Kannada", native: "ಕನ್ನಡ", wispr: "kn" },
  { code: "ta-IN", name: "Tamil", native: "தமிழ்", wispr: "ta" },
  { code: "te-IN", name: "Telugu", native: "తెలుగు", wispr: "te" },
  { code: "bn-IN", name: "Bengali", native: "বাংলা", wispr: "bn" },
  { code: "mr-IN", name: "Marathi", native: "मराठी", wispr: "mr" },
  { code: "en-IN", name: "English", native: "English", wispr: "en" },
];

export function languageName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.name ?? code;
}

export function nativeName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.native ?? code;
}

/** A picker's label: "Tamil · தமிழ்", but "English" once, as its own name is the same word (BUG-159, BUG-189). */
export function languageLabel(code: string): string {
  const l = LANGUAGES.find((x) => x.code === code);
  if (!l) return code;
  return l.native === l.name ? l.name : `${l.name} · ${l.native}`;
}

export const CONSENT_TEXT: Record<LangCode, string> = {
  "hi-IN":
    "नमस्ते। डॉक्टर आपकी बातचीत लिखने के लिए Dictora का उपयोग करेंगे। आवाज़ सेव नहीं होगी, सिर्फ़ लिखा हुआ रिकॉर्ड रहेगा। क्या आप सहमत हैं? हाँ या नहीं बोलिए।",
  "kn-IN":
    "ನಮಸ್ಕಾರ. ನಿಮ್ಮ ಮಾತುಕತೆಯನ್ನು ಬರೆಯಲು ವೈದ್ಯರು Dictora ಬಳಸುತ್ತಾರೆ. ಧ್ವನಿಯನ್ನು ಉಳಿಸುವುದಿಲ್ಲ, ಬರೆದ ದಾಖಲೆ ಮಾತ್ರ ಇರುತ್ತದೆ. ನೀವು ಒಪ್ಪುತ್ತೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.",
  "ta-IN":
    "வணக்கம். உங்கள் உரையாடலை எழுத மருத்துவர் Dictora-ஐப் பயன்படுத்துவார். குரல் சேமிக்கப்படாது, எழுதிய பதிவு மட்டுமே இருக்கும். நீங்கள் சம்மதிக்கிறீர்களா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.",
  "te-IN":
    "నమస్కారం. మీ సంభాషణను రాయడానికి డాక్టర్ Dictora ని ఉపయోగిస్తారు. మీ గొంతు సేవ్ చేయబడదు, రాసిన రికార్డు మాత్రమే ఉంటుంది. మీరు అంగీకరిస్తారా? అవును లేదా కాదు అని చెప్పండి.",
  "bn-IN":
    "নমস্কার। আপনার কথোপকথন লেখার জন্য ডাক্তার Dictora ব্যবহার করবেন। আপনার কণ্ঠস্বর সংরক্ষণ করা হবে না, শুধু লেখা রেকর্ড থাকবে। আপনি কি রাজি? হ্যাঁ বা না বলুন।",
  "mr-IN":
    "नमस्कार. तुमचे बोलणे लिहिण्यासाठी डॉक्टर Dictora वापरतील. आवाज जतन केला जाणार नाही, फक्त लिहिलेली नोंद राहील. तुम्ही सहमत आहात का? हो किंवा नाही सांगा.",
  "en-IN":
    "Hello. The doctor will use Dictora to write down your conversation. Your voice is not saved, only the written record. Do you agree? Please say yes or no.",
};
