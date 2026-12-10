// Words that carry on the phrase before them, not start a new item: the number, dose, timing or
// duration of the same medicine ("… for 3 days", "twice a day", "subah shaam", "after food"), or a
// condition ("… if fever", "… earlier if needed").
const CARRIES_ON = new RegExp(
  `^([\\d½]|(${[
    "for|x|after|before|with|without|at|in|on|till|until|daily|once|twice|thrice|every|alternate",
    "if|or|as|when|unless|earlier|sooner",
    "od|bd|bid|tds|tid|qid|hs|sos|prn|stat|mg|mcg|ml|units?|puffs?|sachets?|teaspoons?|tsp|times|baar",
    "subah|subha|subeh|dopahar|dupahar|dophar|dopehar|shaam|sham|raat|roz|rozana|har|khane|khana|khali|sone",
    "morning|afternoon|evening|night|bedtime|empty|breakfast|lunch|dinner|supper|food|meals?|nashte|nashta",
    "din|days?|weeks?|months?|mahine|mahina|hafte|hafta",
    "one|two|three|four|five|six|half|ek|teen|chaar|paanch|aadhi|dedh|dhai",
  ].join("|")})\\b)`,
  "i",
);
// "After 5 days …" starts the follow-up, a new item.
const FOLLOW_UP = /^after\s+(\d|one|two|three|four|five|six|seven|ten|a)\b/i;

/** True when the text carries on the phrase before it (BUG-113, BUG-114). */
export function carriesOn(text: string): boolean {
  const t = text.trim();
  return CARRIES_ON.test(t) && !FOLLOW_UP.test(t);
}
