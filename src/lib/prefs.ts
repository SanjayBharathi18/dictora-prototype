import type { LangCode } from "../../shared/schemas/api.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";

export function getPref(key: string, fallback: string): string {
  try {
    return localStorage.getItem(`dictora:${key}`) ?? fallback;
  } catch {
    return fallback;
  }
}

/** A whole number kept under `key`, or null when there is none or it is not one. */
export function getCount(key: string): number | null {
  const v = getPref(key, "");
  return /^\d{1,6}$/.test(v) ? Number(v) : null;
}

export function setPref(key: string, value: string): void {
  try {
    localStorage.setItem(`dictora:${key}`, value);
  } catch {
    /* storage unavailable: preference lasts for this page only */
  }
}

/**
 * The language this doctor's patients speak (one per clinic, set in the header).
 * It drives speech capture, consent and patient instructions. The app UI stays English.
 */
export function getPatientLang(fallback: LangCode): LangCode {
  const v = getPref("patientLang", fallback);
  return (LANGUAGES.find((l) => l.code === v)?.code ?? fallback) as LangCode;
}

export function setPatientLang(code: LangCode): void {
  setPref("patientLang", code);
  window.dispatchEvent(new CustomEvent<LangCode>("patientlang", { detail: code }));
}
