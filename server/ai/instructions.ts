import type { LangCode, Patient } from "../../shared/schemas/api.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";
import { LlmInstructions } from "../../shared/schemas/llm.ts";
import { templateInstructions } from "../../shared/i18n/instructions.ts";
import { checkFaithful } from "../../shared/clinical/faithful.ts";
import { rxDisplayName } from "../../shared/clinical/readback.ts";
import type { LlmCall } from "./llm.ts";
import type { Speech } from "../speech.ts";
import { log } from "../log.ts";

export type InstructionsMode = "template" | "live" | "translated";

/**
 * Patient instructions in the patient's language, built only from the confirmed note.
 * Order: LLM rewrite → speech-service translation of the English template → native template.
 * Every machine-written version must pass the faithfulness check (same medicines, numbers).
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
      const text = await args.speech.translate(english, "en-IN", args.language);
      if (text && checkFaithful(text, args.note).ok) return { text, mode: "translated" };
      log("warn", "instructions_unfaithful", { via: "translate" });
    } catch {
      /* fall through to the template */
    }
  }
  return { text: template, mode: "template" };
}

async function viaLlm(
  args: {
    note: ConsultationNote;
    doctorName: string;
    language: LangCode;
    llm: LlmCall | null;
    system: string;
  },
  firstName: string,
): Promise<string | null> {
  const plan = {
    medicines: args.note.plan.rx.map((r) => ({
      name: rxDisplayName(r),
      strength: r.strength,
      dose: r.dose,
      pattern: r.pattern,
      frequency: r.frequency,
      timing: r.timing,
      duration: r.durationValue != null ? `${r.durationValue} ${r.durationUnit}` : null,
      instructions: r.instructions,
    })),
    advice: args.note.plan.advice.map((a) => a.text),
    followUp: args.note.plan.followUp
      ? {
          after: `${args.note.plan.followUp.afterValue} ${args.note.plan.followUp.afterUnit}`,
          condition: args.note.plan.followUp.condition,
        }
      : null,
  };
  try {
    const out = await args.llm!({
      system: args.system,
      user: `<language>${args.language}</language>\n<patient_first_name>${firstName}</patient_first_name>\n<doctor_name>${args.doctorName}</doctor_name>\n<confirmed_plan>${JSON.stringify(plan)}</confirmed_plan>`,
      schema: LlmInstructions,
      label: "instructions",
    });
    const check = checkFaithful(out.text, args.note);
    if (check.ok) return out.text;
    log("warn", "instructions_unfaithful", { via: "llm", problems: check.problems.length });
  } catch {
    /* fall through */
  }
  return null;
}
