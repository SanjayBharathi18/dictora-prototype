const UNITS: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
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
  ek: 1,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  chhah: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  pandrah: 15,
  bees: 20,
  tees: 30,
  pachaas: 50,
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

type Tok = { word: string; raw: string };

function isNumWord(w: string): boolean {
  return w in UNITS || w in TENS || w === "hundred" || w === "sau";
}

function wordValue(w: string): number | null {
  if (w in UNITS) return UNITS[w]!;
  if (w in TENS) return TENS[w]!;
  return null;
}

export function normalizeNumbers(text: string): string {
  const parts = text.split(/(\s+)/);
  const toks: Tok[] = [];
  for (const p of parts) {
    if (/^\s+$/.test(p) || p === "") continue;
    const m = /^([^A-Za-z0-9]*)([A-Za-z]+)([^A-Za-z0-9]*)$/.exec(p);
    toks.push({ word: m ? m[2]!.toLowerCase() : "", raw: p });
  }
  const out: string[] = [];
  let i = 0;
  while (i < toks.length) {
    const t = toks[i]!;
    if (!isNumWord(t.word)) {
      out.push(t.raw);
      i++;
      continue;
    }
    const lead = /^([^A-Za-z0-9]*)/.exec(t.raw)?.[1] ?? "";
    const run: Tok[] = [];
    while (i < toks.length && isNumWord(toks[i]!.word)) {
      run.push(toks[i]!);
      const trail = /([^A-Za-z0-9]*)$/.exec(toks[i]!.raw)?.[1] ?? "";
      i++;
      if (trail) break;
      const last = run[run.length - 1]!.word;
      if (
        (last === "hundred" || last === "sau") &&
        toks[i]?.word === "and" &&
        toks[i + 1] &&
        isNumWord(toks[i + 1]!.word)
      ) {
        i++;
      }
    }
    let decimals = "";
    if (i + 1 < toks.length && toks[i]!.word === "point" && toks[i + 1]!.word in UNITS) {
      i++;
      while (i < toks.length && toks[i]!.word in UNITS && UNITS[toks[i]!.word]! < 10) {
        decimals += String(UNITS[toks[i]!.word]);
        i++;
      }
    }
    const trailing = /([^A-Za-z0-9]*)$/.exec(run[run.length - 1]!.raw)?.[1] ?? "";
    out.push(lead + runToNumber(run.map((r) => r.word)) + (decimals ? "." + decimals : "") + trailing);
  }
  return out.join(" ").replace(/\s+([,.;?!])/g, "$1");
}

function runToNumber(words: string[]): string {
  const vals = words.map((w) => (w === "hundred" || w === "sau" ? -100 : wordValue(w)!));
  const allDigits = vals.every((v) => v >= 0 && v <= 9);
  if (allDigits && vals.length >= 3) {
    if (vals.length <= 4 && vals.every((v) => v <= 2)) return vals.join("-");
    if (vals.slice(0, 3).every((v) => v <= 2) && vals.length <= 5 && vals[0]! >= 0) {
      return vals.slice(0, 3).join("-") + " " + vals.slice(3).join("");
    }
    return vals.join("");
  }
  if (allDigits && vals.length === 2) return vals.join("");
  if (vals.length === 2 && vals[0]! >= 1 && vals[0]! <= 9 && vals[1]! >= 10 && vals[1]! < 100) {
    return String(vals[0]! * 100 + vals[1]!);
  }
  if (
    vals.length === 3 &&
    vals[0]! >= 1 &&
    vals[0]! <= 9 &&
    vals[1]! >= 20 &&
    vals[1]! % 10 === 0 &&
    vals[2]! <= 9
  ) {
    return String(vals[0]! * 100 + vals[1]! + vals[2]!);
  }
  let total = 0;
  let current = 0;
  for (const v of vals) {
    if (v === -100) {
      current = (current || 1) * 100;
    } else if (v >= 20 && current % 100 === 0 && current !== 0 && current % 10 === 0) {
      current += v;
    } else {
      current += v;
    }
  }
  total += current;
  return String(total);
}

export function cleanSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function capitalize(text: string): string {
  const t = cleanSpaces(text);
  return t.charAt(0).toUpperCase() + t.slice(1);
}
