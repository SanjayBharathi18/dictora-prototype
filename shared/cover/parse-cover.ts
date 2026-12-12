import type { CoverScheme } from "../schemas/cover.ts";

/**
 * Which card she says she has (CH-13.R2.3), by rules, in 7 languages, native script and romanised: "I have the
 * Ayushman card", "the 70+ Vay Vandana card", "Arogya Karnataka card", "no card". The LLM (`parse_cover`) runs
 * only when these find nothing and a key exists.
 *
 * Precedence: "no card" wins over a scheme named in the same breath ("I don't have the Ayushman card"), unless
 * the "no" is about the number ("Ayushman card, I don't remember the number"); then the 70+ card, then Arogya
 * Karnataka, then the Ayushman card. A spoken number keeps only its last 4 digits, whatever the script.
 */

export type ParsedCover = { scheme: CoverScheme | null; last4: string | null };

/** The 70+ card: Ayushman Vay Vandana, or "70 plus / senior citizen card". */
const VAY_VANDANA: RegExp[] = [
  /\bva(y|ya|yo)\s*-?\s*vandan/i,
  /\b70\s*(\+|plus|pl[au]s)/i,
  /\bseventy\s*(\+|plus)/i,
  /\bsenior\s+citizens?\b/i,
  /वय\s*व(ं|न्)दन/, // hi, mr (वय वंदना, वय वन्दना)
  /ವಯ(ೋ)?\s*ವಂದನ/, // kn
  /வய(ா|ோ)?\s*வந்தன/, // ta
  /వయ(ో)?\s*వందన/, // te
  /বয়(ো)?\s*বন্দন/, // bn
  /सीनियर\s*सिटि?ज़?ज?न/, // hi
  /ज्येष्ठ\s*नागरिक/, // mr
  /वरिष्ठ\s*नागरिक/, // hi
  /மூத்த\s*குடிமக/, // ta
  /ಹಿರಿಯ\s*ನಾಗರಿಕ/, // kn
  /సీనియర్\s*సిటిజ/, // te
  /వృద్ధుల/, // te
  /প্রবীণ\s*নাগরিক/, // bn
];

/** Arogya Karnataka (AB-ArK). */
const ABARK: RegExp[] = [
  /\barog(y|i)a\s*karnataka\b/i,
  /\bab\s*-?\s*ark\b/i,
  /ಆರೋಗ್ಯ\s*ಕರ್ನಾಟಕ/, // kn
  /आरोग्य\s*कर्नाटक/, // hi, mr
  /ஆரோக்(கி)?ய\s*கர்நாடகா?/, // ta
  /ఆరోగ్య\s*కర్ణాటక/, // te
  /আরোগ্য\s*কর্ণাটক/, // bn
];

/** The Ayushman card (PM-JAY). */
const PMJAY: RegExp[] = [
  /\baa?yush?(a)?m(a|aa)n\b/i,
  /\bpm\s*-?\s*jay\b/i,
  /\bgolden\s+card\b/i,
  /आयुष्मान/, // hi, mr
  /ಆಯುಷ್ಮಾನ್/, // kn
  /ஆயுஷ்ம(ா)?ன்/, // ta
  /ఆయుష్మాన్/, // te
  /আয়ুষ্মান/, // bn
];

/** "No", "don't have", "not there", in each language. */
const NEGATION: RegExp[] = [
  /\b(no|not|none|never|without|don'?t|doesn'?t|haven'?t|hasn'?t)\b/i,
  /\bnahi?n?\b|\bnai\b|\bnaahi\b|\bnako\b/i, // hi, mr romanised
  /\billa(i|y)?\b|\billeng/i, // ta, kn romanised
  /\bled(u|hu)\b|\blevu\b/i, // te romanised
  /\bnei\b|\bnai\b/i, // bn romanised
  /नही|नाही/, // hi (नहीं), mr (नाही)
  /ಇಲ್ಲ(?!ಿ)/, // kn (not ಇಲ್ಲಿ, "here")
  /இல்ல(?![மத])/, // ta (இல்லை, இல்ல; not இல்லம், "home")
  /లేదు|లేవు/, // te
  /নেই|নাই/, // bn
];

/** "Not sure", "don't know": no answer yet, not "no card". */
const UNSURE: RegExp[] = [
  /\bnot\s+sure\b|\bdon'?t\s+know\b|\bno\s+idea\b/i,
  /\bpata\s+nahi|\bmaalum\s+nahi|\btheriyala|\btheriyadhu|\bgottilla|\bteliyadu|\bjani\s+na\b|\bmahit\s+nahi/i,
  /पता\s*नही|मालूम\s*नही|माहीत\s*नाही|माहिती\s*नाही/, // hi, mr
  /தெரியல|தெரியாது/, // ta
  /ಗೊತ್ತಿಲ್ಲ/, // kn
  /తెలియదు|తెలీదు/, // te
  /জানি\s*না/, // bn
];

/** Words for "number": a "no" next to them is about the number, not the card. */
const NUMBER_WORD =
  /\bnumb?er\b|\bnambar\b|\bno\.\s*\d|नंबर|नम्बर|क्रमांक|ಸಂಖ್ಯೆ|ನಂಬರ್|எண்|நம்பர்|నంబర్|సంఖ్య|নম্বর|সংখ্যা/i;

/** Native digits of the 7 languages' scripts → 0-9. */
const DIGIT_BLOCKS = [0x0966, 0x09e6, 0x0be6, 0x0c66, 0x0ce6]; // Devanagari, Bengali, Tamil, Telugu, Kannada

export function latinDigits(text: string): string {
  return text.replace(/[०-९০-৯௦-௯౦-౯೦-೯]/g, (ch) => {
    const code = ch.charCodeAt(0);
    const start = DIGIT_BLOCKS.find((b) => code >= b && code <= b + 9)!;
    return String(code - start);
  });
}

/**
 * The last 4 digits of the last number of 4 digits or more ("ending 4821", "1234 5678 9012"). A shorter number
 * ("70 plus") is not a card number. The rest of the number is dropped here and never kept.
 */
export function last4Of(text: string): string | null {
  const runs = latinDigits(text).match(/\d(?:[\s-]?\d)*/g) ?? [];
  const long = runs.map((r) => r.replace(/\D/g, "")).filter((r) => r.length >= 4);
  const last = long.at(-1);
  return last ? last.slice(-4) : null;
}

/** A card number as read by the LLM → its last 4 letters or digits, or null. */
export function maskLast4(cardNumber: string | null | undefined): string | null {
  const clean = latinDigits(cardNumber ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return clean.length >= 4 ? clean.slice(-4) : null;
}

const any = (res: RegExp[], text: string) => res.some((re) => re.test(text));

export function parseCover(text: string): ParsedCover {
  const s = (text ?? "").normalize("NFC").trim();
  if (!s) return { scheme: null, last4: null };
  const last4 = last4Of(s);
  const named: CoverScheme | null = any(VAY_VANDANA, s)
    ? "vay_vandana"
    : any(ABARK, s)
      ? "abark"
      : any(PMJAY, s)
        ? "pmjay"
        : null;
  // "card no. 4821" is a number, not a "no".
  const words = s.replace(/\bno\.?\s*:?\s*(?=\d)/gi, " number ");
  if (any(UNSURE, words)) return { scheme: named, last4 };
  if (any(NEGATION, words) && !(named && NUMBER_WORD.test(words))) return { scheme: "none", last4: null };
  return { scheme: named, last4 };
}
