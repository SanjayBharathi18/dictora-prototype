import type { LangCode } from "../schemas/api.ts";
import type { Dose } from "../schemas/platform.ts";
import { t } from "../i18n/t.ts";
import { WORDS } from "../i18n/instructions.ts";

/**
 * The words the app says for one dose (CH-09.R5.2), from fixed phrases (`say.*`) and the instruction
 * words (`WORDS`), never free text, so it needs no AI and no translation service. The medicine name
 * stays as the doctor wrote it.
 *
 *   ta-IN: "இரவு 8 மணி மருந்து: Metformin 500 — 1 மாத்திரை, சாப்பிட்ட பிறகு. மருந்து சாப்பிட்டீர்களா?"
 *   en-IN: "The night dose at 8 o'clock: Metformin 500 — 1 tablet, after food. Did you take it?"
 */
export function doseLine(
  dose: Pick<Dose, "dueAt" | "medicine" | "strength" | "dose" | "timing">,
  lang: LangCode,
): string {
  return `${doseWhat(dose, lang)} ${t("say.didYouTake", lang)}`;
}

/** The dose without the question: when, what, how much, and with food or not. A dash after the strength, as on
    the visit page: "Amlodipine 5 — 1 tablet", not "Amlodipine 5, 1 tablet" (BUG-148). */
export function doseWhat(
  dose: Pick<Dose, "dueAt" | "medicine" | "strength" | "dose" | "timing">,
  lang: LangCode,
): string {
  const w = WORDS[lang];
  const hour = Number(dose.dueAt.slice(11, 13));
  const part = hour < 12 ? w.morning : hour < 17 ? w.afternoon : w.night;
  const head = t("say.doseAt", lang, { part, hour: hour % 12 || 12 });
  const name = [dose.medicine, dose.strength?.replace(/\s*(mg|mcg|ml|g|%)$/i, "")].filter(Boolean).join(" ");
  const amount = dose.dose ? dose.dose.replace(/tablets?/, w.tablet).replace(/capsules?/, w.capsule) : "";
  const timing = dose.timing && dose.timing !== "any" ? w[dose.timing] : "";
  const how = [amount, timing].filter(Boolean).join(", ");
  return `${head} ${[name, how].filter(Boolean).join(" — ")}${w.stop}`;
}
