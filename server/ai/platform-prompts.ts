import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const DIR = fileURLToPath(new URL("../../prompts/runtime/platform/", import.meta.url));
const cache = new Map<string, string>();

/**
 * A patient-platform prompt (CH-10 to CH-15): `prompts/runtime/platform/_common.md` followed by `<name>.md`.
 * Each feature owns its own prompt files, so no shared list needs editing. The scribe's prompts stay in
 * `prompts.ts`. Throws if the file is missing, so a feature's tests catch a typo.
 */
export function platformPrompt(name: string, dir = DIR): string {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`bad prompt name: ${name}`);
  const key = `${dir}\0${name}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const common = readFileSync(join(dir, "_common.md"), "utf8").trim();
  const text = `${common}\n\n${readFileSync(join(dir, `${name}.md`), "utf8").trim()}`;
  cache.set(key, text);
  return text;
}
