import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const DIR = fileURLToPath(new URL("../../prompts/runtime/", import.meta.url));

export type PromptName = "qa" | "findings" | "diagnosis" | "plan" | "instructions" | "quick-add";

export function loadPrompts(dir = DIR): Record<PromptName, string> {
  const common = readFileSync(join(dir, "_common.md"), "utf8").trim();
  const read = (name: PromptName) => `${common}\n\n${readFileSync(join(dir, `${name}.md`), "utf8").trim()}`;
  return {
    qa: read("qa"),
    findings: read("findings"),
    diagnosis: read("diagnosis"),
    plan: read("plan"),
    instructions: read("instructions"),
    "quick-add": read("quick-add"),
  };
}
