import type { LangCode } from "../schemas/api.ts";
import { ui as core } from "./ui/core.ts";
import { ui as p4share } from "./ui/p4share.ts";
import { ui as p4sources } from "./ui/p4sources.ts";
import { ui as p2 } from "./ui/p2.ts";
import { ui as p3 } from "./ui/p3.ts";
import { ui as p1 } from "./ui/p1.ts";
import { ui as p5 } from "./ui/p5.ts";
import { ui as journey } from "./ui/journey.ts";

/**
 * Interface text for the patient side (CH-09, C10). Every string the patient app shows or speaks
 * comes from `t()`. Each feature owns one dictionary in `shared/i18n/ui/` and prefixes its keys with
 * its own name (`p4share.…`, `p2.…`); core uses `me.…`, `label.…` and `say.…`. A key must not be in
 * two dictionaries (a test checks).
 *
 *   t("me.home.hello", "ta-IN", { name: "Meenakshi" }) → "வணக்கம், Meenakshi"
 *
 * A language a key lacks falls back to English, then to the key itself, so a missing string shows up
 * plainly instead of breaking the page.
 */
export type Dict = Record<string, Partial<Record<LangCode, string>>>;
export type Vars = Record<string, string | number>;
/** The shape of `t`: `t(key, lang, vars?)`. */
export type Translate = (key: string, lang: LangCode, vars?: Vars) => string;

/** Every dictionary, in the order the features were planned. */
export const DICTIONARIES: readonly { feature: string; ui: Dict }[] = [
  { feature: "core", ui: core },
  { feature: "p4share", ui: p4share },
  { feature: "p4sources", ui: p4sources },
  { feature: "p2", ui: p2 },
  { feature: "p3", ui: p3 },
  { feature: "p1", ui: p1 },
  { feature: "p5", ui: p5 },
  { feature: "journey", ui: journey },
];

/** `{name}` → vars.name. A placeholder with no value is left as it is. */
export function interpolate(text: string, vars: Vars = {}): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** A `t()` over some dictionaries (the app's is over all of them). */
export function createT(dicts: readonly { ui: Dict }[]): Translate {
  const all: Dict = Object.assign({}, ...dicts.map((d) => d.ui));
  return (key, lang, vars) => {
    const entry = all[key];
    return interpolate(entry?.[lang] ?? entry?.["en-IN"] ?? key, vars);
  };
}

export const t: Translate = createT(DICTIONARIES);

/** Keys found in more than one dictionary (must be none). */
export function duplicateKeys(dicts: readonly { feature: string; ui: Dict }[] = DICTIONARIES): string[] {
  const seen = new Map<string, string>();
  const dup: string[] = [];
  for (const d of dicts)
    for (const k of Object.keys(d.ui)) {
      if (seen.has(k)) dup.push(`${k} (${seen.get(k)}, ${d.feature})`);
      else seen.set(k, d.feature);
    }
  return dup;
}
