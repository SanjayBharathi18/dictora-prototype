import { asciiDigits } from "../parse/numbers.ts";

/**
 * Her home pincode, said or typed (CH-14.R1.2). Speech recognisers write a pincode as digits ("560011",
 * "5 6 0 0 1 1", "5,60,011", "೫೬೦೦೧೧") or as number words, in English or in her language ("five six double zero
 * one one", "ஐந்து ஆறு பூஜ்ஜியம் பூஜ்ஜியம் ஒன்று ஒன்று"). Each becomes 6 digits, or nothing: a pincode is never guessed
 * from fewer or more digits, and the screen reads it back before it is saved.
 */

/** 6 digits, not starting with 0. */
export const PINCODE_RE = /^[1-9]\d{5}$/;

/** Digit words in the seven languages (native script, and romanised Hindi), plus English said in Tamil script. */
const DIGIT_WORDS: [string, string[]][] = [
  [
    "0",
    [
      "zero",
      "oh",
      "o",
      "nought",
      "shunya",
      "शून्य",
      "ज़ीरो",
      "जीरो",
      "பூஜ்ஜியம்",
      "பூஜ்யம்",
      "சுழியம்",
      "சைபர்",
      "ஜீரோ",
      "ಸೊನ್ನೆ",
      "ಶೂನ್ಯ",
      "ಜೀರೋ",
      "సున్నా",
      "జీరో",
      "শূন্য",
      "জিরো",
    ],
  ],
  ["1", ["one", "ek", "एक", "ஒன்று", "ஒண்ணு", "ஒன்னு", "ஒன்", "ಒಂದು", "ఒకటి", "এক"]],
  ["2", ["two", "do", "दो", "दोन", "இரண்டு", "ரெண்டு", "டூ", "ಎರಡು", "రెండు", "দুই", "দু"]],
  ["3", ["three", "teen", "तीन", "மூன்று", "மூணு", "த்ரீ", "ಮೂರು", "మూడు", "তিন"]],
  ["4", ["four", "char", "chaar", "चार", "நான்கு", "நாலு", "ஃபோர்", "ಫೋರ್", "ನಾಲ್ಕು", "నాలుగు", "চার"]],
  ["5", ["five", "paanch", "panch", "पांच", "पाँच", "पाच", "ஐந்து", "அஞ்சு", "ஃபைவ்", "ಐದು", "ఐదు", "পাঁচ"]],
  ["6", ["six", "chhe", "chhah", "छह", "छः", "छे", "सहा", "ஆறு", "சிக்ஸ்", "ಆರು", "ఆరు", "ছয়"]],
  ["7", ["seven", "saat", "सात", "ஏழு", "செவன்", "ಏಳು", "ఏడు", "সাত"]],
  ["8", ["eight", "aath", "आठ", "எட்டு", "எய்ட்", "ಎಂಟು", "ఎనిమిది", "আট"]],
  ["9", ["nine", "nau", "नौ", "नऊ", "ஒன்பது", "நைன்", "ಒಂಬತ್ತು", "తొమ్మిది", "নয়"]],
];

const word = (w: string) => w.normalize("NFC").toLowerCase();

const DIGIT = new Map<string, string>(DIGIT_WORDS.flatMap(([d, ws]) => ws.map((w) => [word(w), d] as const)));

/** "double five" → 55. */
const TIMES = new Map<string, number>(
  [
    ["double", 2],
    ["डबल", 2],
    ["டபுள்", 2],
    ["ಡಬಲ್", 2],
    ["డబుల్", 2],
    ["ডাবল", 2],
    ["triple", 3],
    ["ट्रिपल", 3],
    ["ட்ரிபிள்", 3],
    ["ಟ್ರಿಪಲ್", 3],
    ["ట్రిపుల్", 3],
    ["ট্রিপল", 3],
  ].map(([w, n]) => [word(w as string), n as number]),
);

const TEENS: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

/**
 * The pincode in what she said, or null. Digits and number words next to each other form one run; any other word
 * ends it ("my pincode is 560011, 3rd block" → "560011"). The first run of exactly 6 digits wins; else all runs
 * together, if they make 6 ("five six zero, umm, zero one one").
 */
export function pincodeFromSpeech(text: string): string | null {
  const tokens = asciiDigits(text.normalize("NFC"))
    .toLowerCase()
    .replace(/[,.;:!?()"'“”‘’/\\–—-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const runs: string[] = [];
  let run = "";
  let times = 1;
  const end = () => {
    if (run) runs.push(run);
    run = "";
    times = 1;
  };
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i]!;
    const lead = /^(\d+)(\D.*)?$/u.exec(w);
    if (lead && /^(st|nd|rd|th)$/.test(lead[2] ?? "")) {
      end(); // "3rd block" is a word, not a digit
      continue;
    }
    if (lead) {
      // "560011ல": the digits, then the suffix ends the run.
      run += lead[1]!.length === 1 ? lead[1]!.repeat(times) : lead[1]!;
      times = 1;
      if (lead[2]) end();
      continue;
    }
    const n = TIMES.get(w);
    if (n) {
      times = n;
      continue;
    }
    if (Object.hasOwn(TENS, w)) {
      // "sixty one" → 61; "sixty" → 60.
      const unit = DIGIT.get(tokens[i + 1] ?? "");
      if (unit && unit !== "0") {
        run += String(TENS[w]! + Number(unit));
        i++;
      } else run += String(TENS[w]!);
      times = 1;
      continue;
    }
    if (Object.hasOwn(TEENS, w)) {
      run += String(TEENS[w]!);
      times = 1;
      continue;
    }
    const d = DIGIT.get(w);
    if (d) {
      run += d.repeat(times);
      times = 1;
      continue;
    }
    end();
  }
  end();
  const six = runs.find((r) => PINCODE_RE.test(r));
  if (six) return six;
  const all = runs.join("");
  return PINCODE_RE.test(all) ? all : null;
}

/** A typed pincode: her script's digits and spaces allowed ("५६० ०११" → "560011"); else null. */
export function typedPincode(text: string): string | null {
  const digits = asciiDigits(text).replace(/[\s-]+/g, "");
  return PINCODE_RE.test(digits) ? digits : null;
}

/** Digit by digit, to read back: "560011" → "5 6 0 0 1 1". */
export function spokenDigits(pincode: string): string {
  return pincode.split("").join(" ");
}
