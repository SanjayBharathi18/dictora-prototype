import { api } from "../lib/api.ts";
import { toast } from "../lib/toast.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { LangCode, Patient } from "../../shared/schemas/api.ts";
import type { Store } from "./store.ts";
import type { Voice } from "./voice.ts";

/**
 * The language this patient speaks drives consent, speech and instructions. Opening a visit never
 * rewrites it: the header picker follows the patient instead (BUG-043). The app UI stays English.
 */
export function createPatientLanguage(initial: LangCode) {
  let patientLangCode = initial;
  const patientLang = (): LangCode => patientLangCode;
  const picker = document.getElementById("patient-lang") as HTMLSelectElement | null;
  if (picker) picker.value = patientLang();

  /** Changing the picker inside a consult is the doctor's choice for this patient: save it. */
  function listen(deps: { store: Store; voice: Pick<Voice, "micOpen" | "stopMic" | "idleDock"> }): void {
    const { store, voice } = deps;
    window.addEventListener("patientlang", (e) => {
      const s = store.get();
      const lang = (e as CustomEvent<LangCode>).detail;
      if (s.locked || lang === patientLangCode) {
        if (picker) picker.value = patientLang();
        return;
      }
      if (voice.micOpen()) voice.stopMic();
      api<Patient>("PATCH", `/patients/${s.patient.id}`, { preferredLanguage: lang })
        .then((patient) => {
          patientLangCode = patient.preferredLanguage;
          store.set({ patient });
          voice.idleDock();
          toast(
            `${patient.name.split(" ")[0]} speaks ${languageName(patientLangCode)} now. The app stays in English.`,
          );
        })
        .catch(() => {
          if (picker) picker.value = patientLang();
          toast("Could not change the patient's language. Try again.", { tone: "danger" });
        });
    });
  }

  return { get: patientLang, listen };
}
