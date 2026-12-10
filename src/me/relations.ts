import type { Vars } from "../../shared/i18n/t.ts";

/** The relations a family member can have to her; each has a `me.relation.*` string. */
export const RELATIONS = [
  "son",
  "daughter",
  "husband",
  "wife",
  "mother",
  "father",
  "brother",
  "sister",
  "other",
] as const;

/** "son" → "மகன்"; a relation outside the list stays as it was typed. */
export function relationText(relation: string | null, t: (key: string, vars?: Vars) => string): string {
  if (!relation) return t("me.relation.other");
  return (RELATIONS as readonly string[]).includes(relation) ? t(`me.relation.${relation}`) : relation;
}
