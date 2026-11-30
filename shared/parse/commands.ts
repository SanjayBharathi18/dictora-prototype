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

const YES_RE =
  /^(yes|yeah|yep|ok|okay|correct|right|agree|confirmed|haan|han|ha|haa|ji|ji haan|theek hai|thik hai|sahi hai|sahi|हाँ|हां|जी|ठीक है|सही है|houdu|howdu|ಹೌದು|sari|ಸರಿ|aama|aamam|ஆமா|ஆமாம்|சரி|avunu|అవును|sare|సరే|hyan|হ্যাঁ|ho|hoy|हो|होय|barobar|बरोबर)$/i;
const NO_RE =
  /^(no|nope|wrong|change|nahi|nahin|na|galat|नहीं|नही|ना|गलत|illa|ಇಲ್ಲ|illai|இல்லை|kaadu|కాదు|ledu|না|nako|नाही)$/i;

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

export function parseYesNo(text: string): "yes" | "no" | "repeat" | null {
  const t = normalizeUtterance(text);
  if (!t) return null;
  if (/^(repeat|say again|phir se|dobara)$/.test(t)) return "repeat";
  const words = t.split(" ");
  const first2 = words.slice(0, 2).join(" ");
  if (YES_RE.test(t) || YES_RE.test(first2) || YES_RE.test(words[0]!)) return "yes";
  if (NO_RE.test(t) || NO_RE.test(words[0]!)) return "no";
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
