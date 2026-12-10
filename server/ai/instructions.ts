import type { LangCode, Patient } from "../../shared/schemas/api.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";
import { LlmInstructions } from "../../shared/schemas/llm.ts";
import { templateInstructions } from "../../shared/i18n/instructions.ts";
import { checkFaithful } from "../../shared/clinical/faithful.ts";
import { rxDisplayName } from "../../shared/clinical/readback.ts";
import type { LlmCall } from "./llm.ts";
import { promptText } from "./prompt-input.ts";
import type { Speech } from "../speech.ts";
import { log } from "../log.ts";

export type InstructionsMode = "template" | "live" | "translated";

/**
 * Patient instructions in the patient's language, built only from the confirmed note.
 * Order: LLM rewrite → speech-service translation of the English template → native template.
 * Every machine-written version must pass the faithfulness check (same medicines, doses, times of
 * day, durations and no other numbers). `signal` ends the LLM and translation calls early (BUG-098).
 */
export async function patientInstructions(args: {
  note: ConsultationNote;
  patient: Patient;
  doctorName: string;
  language: LangCode;
  llm: LlmCall | null;
  speech: Speech | null;
  live: boolean;
  system: string;
  signal?: AbortSignal;
}): Promise<{ text: string; mode: InstructionsMode }> {
  const firstName = args.patient.name.split(" ")[0] ?? args.patient.name;
  const template = templateInstructions(args.note, args.language, firstName, args.doctorName);
  if (args.live && args.llm) {
    const out = await viaLlm(args, firstName);
    if (out) return { text: out, mode: "live" };
  }
  if (args.speech && args.language !== "en-IN") {
    try {
      const english = templateInstructions(args.note, "en-IN", firstName, args.doctorName);
      const text = await args.speech.translate(english, "en-IN", args.language, args.signal);
      const check = checkFaithful(text, args.note, args.language);
      if (text && check.ok) return { text, mode: "translated" };
      log("warn", "instructions_unfaithful", { via: "translate", problems: check.problems.length });
    } catch {
      /* fall through to the template */
    }
  }
  return { text: template, mode: "template" };
}

/** "5 days", "5" when the unit is missing, null when there is no value (never "null null": BUG-075). */
function amount(value: number | null, unit: string | null): string | null {
  if (value == null) return null;
  return unit ? `${value} ${unit}` : String(value);
}

async function viaLlm(
  args: {
    note: ConsultationNote;
    doctorName: string;
    language: LangCode;
    llm: LlmCall | null;
    system: string;
    signal?: AbortSignal;
  },
  firstName: string,
): Promise<string | null> {
  const fu = args.note.plan.followUp;
  const plan = {
    medicines: args.note.plan.rx.map((r) => ({
      name: rxDisplayName(r),
      strength: r.strength,
      dose: r.dose,
      pattern: r.pattern,
      frequency: r.frequency,
      timing: r.timing,
      duration: amount(r.durationValue, r.durationUnit),
      instructions: r.instructions,
    })),
    advice: args.note.plan.advice.map((a) => a.text),
    followUp: fu ? { after: amount(fu.afterValue, fu.afterUnit), condition: fu.condition } : null,
  };
  // Names and note text can't close or open a tag (BUG-088); the plan stays valid JSON.
  const user = [
    `<language>${args.language}</language>`,
    `<patient_first_name>${promptText(firstName)}</patient_first_name>`,
    `<doctor_name>${promptText(args.doctorName)}</doctor_name>`,
    `<confirmed_plan>${promptText(JSON.stringify(plan))}</confirmed_plan>`,
  ].join("\n");
  try {
    const out = await args.llm!({
      system: args.system,
      user,
      schema: LlmInstructions,
      label: "instructions",
      signal: args.signal,
    });
    const check = checkFaithful(out.text, args.note, args.language);
    if (check.ok) return out.text;
    log("warn", "instructions_unfaithful", { via: "llm", problems: check.problems.length });
  } catch {
    /* fall through */
  }
  return null;
}
