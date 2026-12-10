export type CommandIntent =
  | { intent: "next" }
  | { intent: "back" }
  | { intent: "go"; stage: "consent" | "talk" | "diagnose" | "plan" | "review" }
  | { intent: "stop" }
  | { intent: "listen" }
  | { intent: "delete_last" }
  | { intent: "delete_row"; row: number }
  | { intent: "read_back" }
  | { intent: "confirm" }
  | { intent: "yes" }
  | { intent: "no" }
  | { intent: "repeat" }
  | { intent: "last_visit" }
  | { intent: "repeat_rx" }
  | { intent: "allergies" }
  | { intent: "print" }
  | { intent: "play_patient" }
  | { intent: "send" }
  | { intent: "start_next" };

export type CommandContext = "conversation" | "dictation" | "answer";

const WAKE_RE =
  /^\s*(?:hey\s+|ok\s+|okay\s+)?(?:dictora|dictara|diktora|dictaura|dictator|dick\s?tora|डिक्टोरा)[\s,.:!-]*/i;

const REPEAT_RE = /^(repeat|say again|phir se|dobara)$/;
/** Politeness words. They never decide an answer, except "ji" on its own, which is a polite yes. */
const PARTICLES = new Set(["ji", "jee", "जी", "please", "sir", "madam", "doctor"]);
const NO_WORDS = new Set([
  ...["no", "nope", "wrong", "change", "nahi", "nahin", "na", "galat", "nako"],
  ...["नहीं", "नही", "ना", "गलत", "नाही"],
  ...["illa", "ಇಲ್ಲ", "illai", "இல்லை", "kaadu", "కాదు", "ledu", "లేదు", "না"],
]);
const YES_PHRASES: string[][] = [
  ...[
    ...["yes", "yeah", "yep", "ok", "okay", "correct", "right", "agree", "confirmed"],
    ...["haan", "han", "ha", "haa", "sahi", "हाँ", "हां", "हो", "होय", "barobar", "बरोबर", "ho", "hoy"],
    ...["houdu", "howdu", "ಹೌದು", "sari", "ಸರಿ", "aama", "aamam", "ஆமா", "ஆமாம்", "சரி"],
    ...["avunu", "అవును", "sare", "సరే", "hyan", "হ্যাঁ"],
  ].map((w) => [w]),
  ["theek", "hai"],
  ["thik", "hai"],
  ["sahi", "hai"],
  ["ठीक", "है"],
  ["सही", "है"],
];
/** "theek nahi", "sahi nahi": the negation belongs to the word before it, so this is a no. */
const NEGATABLE = new Set(["theek", "thik", "sahi", "ठीक", "सही", "ok", "okay", "correct", "right"]);

function containsPhrase(words: string[], phrase: string[]): boolean {
  for (let i = 0; i + phrase.length <= words.length; i++) {
    if (phrase.every((p, j) => words[i + j] === p)) return true;
  }
  return false;
}

const TABLE: [RegExp, CommandIntent][] = [
  [/^(next|next step|continue|aage|agla|आगे)$/i, { intent: "next" }],
  [/^(back|go back|previous|peeche|wapas|पीछे)$/i, { intent: "back" }],
  [/^(go to |open )?(consent)$/i, { intent: "go", stage: "consent" }],
  [/^(go to |open )?(talk|conversation|q ?(and|&) ?a|questions)$/i, { intent: "go", stage: "talk" }],
  [/^(go to |open )?(findings|examination|examine|vitals)$/i, { intent: "go", stage: "diagnose" }],
  [/^(go to |open )?(diagnosis|diagnose)$/i, { intent: "go", stage: "diagnose" }],
  [/^(go to |open )?(plan|tests|advice)$/i, { intent: "go", stage: "plan" }],
  [/^(go to |open )?(review|summary|prescription|medicines|rx)$/i, { intent: "go", stage: "review" }],
  [/^(stop|pause|stop listening|ruko|band karo|रुको)$/i, { intent: "stop" }],
  [/^(listen|start|start listening|start recording|suno|shuru karo)$/i, { intent: "listen" }],
  [
    /^(delete last|remove last|remove last medicine|delete last medicine|undo|aakhri hatao)$/i,
    { intent: "delete_last" },
  ],
  [/^(read back|read prescription|read it back|padh ke sunao)$/i, { intent: "read_back" }],
  [/^(confirm|save and confirm|finalize|finalise|done|confirm karo|ho gaya)$/i, { intent: "confirm" }],
  [/^(repeat|say again|phir se|dobara)$/i, { intent: "repeat" }],
  [
    /^(what did we give last time|last prescription|last time|pichli baar kya diya)$/i,
    { intent: "last_visit" },
  ],
  [/^(repeat last prescription|same medicines|wahi dawai)$/i, { intent: "repeat_rx" }],
  [/^(any allergies|allergies|allergy hai kya)$/i, { intent: "allergies" }],
  [/^(print|print prescription|print karo)$/i, { intent: "print" }],
  [/^(play for patient|explain to patient|play|mareez ko sunao)$/i, { intent: "play_patient" }],
  [/^(send|send to patient|send prescription|whatsapp)$/i, { intent: "send" }],
  [/^(start next|next patient|start next patient)$/i, { intent: "start_next" }],
];

export function normalizeUtterance(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:"'।]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Yes / no for consent and read-back. The whole answer counts, not its first word, and a no
 * anywhere wins over a polite "ji": "ji nahi" is a no (BUG-029). A mix of both is asked again.
 */
export function parseYesNo(text: string): "yes" | "no" | "repeat" | null {
  const t = normalizeUtterance(text);
  if (!t) return null;
  if (REPEAT_RE.test(t)) return "repeat";
  // "na" is a no only as the whole answer or its first word; elsewhere it is a tag ("haan na").
  const words = t.split(" ").filter((w, i, all) => !(NEGATABLE.has(w) && NO_WORDS.has(all[i + 1] ?? "")));
  const hasNo = words.some((w, i) => NO_WORDS.has(w) && (w !== "na" || i === 0));
  const content = words.filter((w) => !PARTICLES.has(w));
  const hasYes = YES_PHRASES.some((p) => containsPhrase(content, p));
  if (hasNo && hasYes) return null;
  if (hasNo) return "no";
  if (hasYes) return "yes";
  if (content.length === 0) return "yes";
  return null;
}

export function hasWakeWord(text: string): boolean {
  return WAKE_RE.test(text);
}

export function parseCommand(text: string, context: CommandContext): CommandIntent | null {
  const woke = WAKE_RE.test(text);
  if (context === "answer") {
    const yn = parseYesNo(text.replace(WAKE_RE, ""));
    if (yn === "yes") return { intent: "yes" };
    if (yn === "no") return { intent: "no" };
    if (yn === "repeat") return { intent: "repeat" };
    return null;
  }
  const body = normalizeUtterance(text.replace(WAKE_RE, ""));
  if (!body) return null;
  if (context === "conversation" && !woke) return null;
  if (!woke && body.split(" ").length > 4) return null;
  const del = /^(?:delete|remove) (?:medicine |row |number )?(\d+)$/.exec(body);
  if (del) return { intent: "delete_row", row: Number(del[1]) };
  for (const [re, cmd] of TABLE) if (re.test(body)) return cmd;
  if (woke) {
    const yn = parseYesNo(body);
    if (yn === "yes") return { intent: "yes" };
    if (yn === "no") return { intent: "no" };
  }
  return null;
}
