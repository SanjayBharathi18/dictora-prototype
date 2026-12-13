import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const DIR = fileURLToPath(new URL("../../prompts/runtime/", import.meta.url));

export type PromptName =
  | "qa"
  | "findings"
  | "diagnosis"
  | "plan"
  | "instructions"
  | "quick-add"
  /** Hearing a consultation clip: who said what, word for word, with English. */
  | "listen"
  /** Hearing the doctor's dictation for the English record. */
  | "listen-dictation";

export function loadPrompts(dir = DIR): Record<PromptName, string> {
  const common = readFileSync(join(dir, "_common.md"), "utf8").trim();
  const own = (name: PromptName) => readFileSync(join(dir, `${name}.md`), "utf8").trim();
  const read = (name: PromptName) => `${common}\n\n${own(name)}`;
  return {
    qa: read("qa"),
    findings: read("findings"),
    diagnosis: read("diagnosis"),
    plan: read("plan"),
    instructions: read("instructions"),
    "quick-add": read("quick-add"),
    // The listening prompts hear audio, not text, and return no sourceText: they carry their own rules.
    listen: own("listen"),
    "listen-dictation": own("listen-dictation"),
  };
}
