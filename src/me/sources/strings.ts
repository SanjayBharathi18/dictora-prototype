import type { Vars } from "../../../shared/i18n/t.ts";

/**
 * The record sources' interface text lives in `shared/i18n/ui/p4sources.ts`, every key prefixed "p4sources.". Views
 * call `tt("upload.intro")`, which looks up that key with the prefix; `strings.test.ts` here checks that
 * every `tt()` key exists. (`src/me/strings.test.ts` reads every literal `t()` key here as a core
 * key, so this code never writes its keys that way.)
 */
export type TT = (key: string, vars?: Vars) => string;

export function sourcesT(t: (key: string, vars?: Vars) => string): TT {
  return (key, vars) => t(`p4sources.${key}`, vars);
}
