import type { Dict } from "../t.ts";

/**
 * Interface text for the assistant (P2), owned by CH-12. Keys start with "p2." and have all 7 languages
 * (machine-quality, needs review; Tamil checked for the demo). `p2.say.*` are the fixed sentences the
 * assistant shows and speaks; the server builds replies from them, so a reply never depends on an AI.
 * Medicine names, 108 and 14416 are never translated.
 */
export const ui: Dict = {
  // ── Emergency (C17): one fixed reply, nothing else answers ──
  "p2.say.emergency": {
    "en-IN": "This could be an emergency. Go to the nearest hospital now or call 108.",
    "hi-IN": "यह आपातकाल हो सकता है। अभी नज़दीकी अस्पताल जाइए या 108 पर कॉल कीजिए।",
    "kn-IN": "ಇದು ತುರ್ತು ಪರಿಸ್ಥಿತಿ ಆಗಿರಬಹುದು. ಈಗಲೇ ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗೆ ಹೋಗಿ ಅಥವಾ 108 ಗೆ ಕರೆ ಮಾಡಿ.",
    "ta-IN": "இது அவசர நிலையாக இருக்கலாம். உடனே அருகிலுள்ள மருத்துவமனைக்குச் செல்லுங்கள், அல்லது 108-ஐ அழையுங்கள்.",
    "te-IN": "ఇది అత్యవసర పరిస్థితి కావచ్చు. వెంటనే దగ్గరలోని ఆసుపత్రికి వెళ్ళండి లేదా 108కి కాల్ చేయండి.",
    "bn-IN": "এটি জরুরি অবস্থা হতে পারে। এখনই নিকটতম হাসপাতালে যান অথবা 108-এ কল করুন।",
    "mr-IN": "ही आणीबाणी असू शकते. आत्ताच जवळच्या रुग्णालयात जा किंवा 108 वर कॉल करा.",
  },
  "p2.say.selfHarm": {
    "en-IN": "You are not alone. Call Tele-MANAS on 14416 to talk to someone now. It is free, at any time.",
    "hi-IN": "आप अकेले नहीं हैं। अभी किसी से बात करने के लिए टेली-मानस 14416 पर कॉल कीजिए। यह मुफ़्त है, किसी भी समय।",
    "kn-IN": "ನೀವು ಒಬ್ಬಂಟಿಯಲ್ಲ. ಈಗಲೇ ಯಾರೊಂದಿಗಾದರೂ ಮಾತನಾಡಲು ಟೆಲಿ-ಮಾನಸ್ 14416 ಗೆ ಕರೆ ಮಾಡಿ. ಇದು ಉಚಿತ, ಯಾವಾಗ ಬೇಕಾದರೂ.",
    "ta-IN": "நீங்கள் தனியாக இல்லை. இப்போதே ஒருவரிடம் பேச டெலி-மனஸ் 14416-ஐ அழையுங்கள். இது இலவசம், எந்த நேரத்திலும்.",
    "te-IN": "మీరు ఒంటరి కాదు. ఇప్పుడే ఎవరితోనైనా మాట్లాడటానికి టెలి-మానస్ 14416కి కాల్ చేయండి. ఇది ఉచితం, ఎప్పుడైనా.",
    "bn-IN": "আপনি একা নন। এখনই কারও সঙ্গে কথা বলতে টেলি-মানস 14416-এ কল করুন। এটি বিনামূল্যে, যেকোনো সময়।",
    "mr-IN": "तुम्ही एकटे नाही. आत्ताच कोणाशी तरी बोलण्यासाठी टेली-मानस 14416 वर कॉल करा. हे मोफत आहे, कधीही.",
  },
  "p2.emergency.call": {
    "en-IN": "Call 108",
    "hi-IN": "108 पर कॉल करें",
    "kn-IN": "108 ಗೆ ಕರೆ ಮಾಡಿ",
    "ta-IN": "108-ஐ அழை",
    "te-IN": "108కి కాల్ చేయండి",
    "bn-IN": "108-এ কল করুন",
    "mr-IN": "108 वर कॉल करा",
  },
  "p2.emergency.teleManas": {
    "en-IN": "Call Tele-MANAS 14416",
    "hi-IN": "टेली-मानस 14416 पर कॉल करें",
    "kn-IN": "ಟೆಲಿ-ಮಾನಸ್ 14416 ಗೆ ಕರೆ ಮಾಡಿ",
    "ta-IN": "டெலி-மனஸ் 14416-ஐ அழை",
    "te-IN": "టెలి-మానస్ 14416కి కాల్ చేయండి",
    "bn-IN": "টেলি-মানস 14416-এ কল করুন",
    "mr-IN": "टेली-मानस 14416 वर कॉल करा",
  },
};
