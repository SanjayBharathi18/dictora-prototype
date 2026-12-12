import type { LangCode } from "../schemas/api.ts";
import type { SourceKey, SourceLabel } from "../schemas/platform.ts";
import { t } from "../i18n/t.ts";

/**
 * Source labels (C19, platform.md §4.0). Every line of her record carries exactly one, and its words
 * come only from here (in 7 languages, from `label.*` in `shared/i18n/ui/core.ts`), so a label reads
 * the same on every screen, share and answer.
 *
 *   doctor_confirmed   Doctor-confirmed · Dr X · date
 *   transcript         What was said in the visit · Dr X · date
 *   patient_recording  AI summary of your recording · not checked by a doctor
 *                      (words only: Words from your recording · not checked by a doctor)
 *   ai_read_upload     Read by AI from your upload · not checked by a doctor
 *   abha_demo          ABHA record (demo) · hospital · date
 *   guest_note         Note by Dr X (guest, hospital) · not through Dictora
 *
 * A doctor she shares with reads "her upload" and "her recording" instead (English: doctor screens are English).
 */

/** Who reads the label: her, or her family, in the app ("your upload"), or a doctor she shares with ("her upload"). */
export type LabelReader = "patient" | "doctor";

/** Her own sources as the doctor she shares with reads them (English only). */
const FOR_DOCTOR = {
  ai_read_upload: "Read by AI from her upload · not checked by a doctor",
  patient_recording: "AI summary of her recording · not checked by a doctor",
  patient_recording_words: "Words from her recording · not checked by a doctor",
} as const;

export type SourceMeta = {
  doctor?: string | null;
  hospital?: string | null;
  date?: string | null;
  /** Recordings: false when only her words were kept (no AI summary), so the label never claims one (C9). */
  summarised?: boolean;
  /** Who reads it; default her. */
  reader?: LabelReader;
};

/** "2026-08-12" → "12 Aug 2026" (in the language's own month names). Not a date: as given. */
export function labelDate(date: string, lang: LangCode = "en-IN"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (lang === "en-IN") return `${Number(m[3])} ${MONTHS[d.getUTCMonth()]} ${m[1]}`;
  try {
    return new Intl.DateTimeFormat(lang, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(d);
  } catch {
    return `${Number(m[3])} ${MONTHS[d.getUTCMonth()]} ${m[1]}`;
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const join = (...parts: (string | null | undefined)[]) => parts.filter((p) => p && p.trim()).join(" · ");

export function sourceLabel(key: SourceKey, meta: SourceMeta = {}, lang: LangCode = "en-IN"): SourceLabel {
  const date = meta.date ? labelDate(meta.date, lang) : null;
  const text = (() => {
    switch (key) {
      case "doctor_confirmed":
      case "transcript":
        return join(t(`label.${key}`, lang), meta.doctor, date);
      case "patient_recording":
        if (meta.reader === "doctor")
          return meta.summarised === false
            ? FOR_DOCTOR.patient_recording_words
            : FOR_DOCTOR.patient_recording;
        return t(
          meta.summarised === false ? "label.patient_recording_words" : "label.patient_recording",
          lang,
        );
      case "ai_read_upload":
        return meta.reader === "doctor" ? FOR_DOCTOR.ai_read_upload : t(`label.${key}`, lang);
      case "abha_demo":
        return join(t("label.abha_demo", lang), meta.hospital, date);
      case "guest_note": {
        const doctor = meta.doctor?.trim() || t("label.a_doctor", lang);
        return meta.hospital?.trim()
          ? t("label.guest_note", lang, { doctor, hospital: meta.hospital.trim() })
          : t("label.guest_note_nohospital", lang, { doctor });
      }
    }
  })();
  return { key, text };
}
