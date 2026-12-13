import type { Flag } from "../../shared/schemas/note.ts";
import type { Stage } from "./stages.ts";
import type { State } from "./store.ts";

/** What the consult views call when the doctor acts on a control; main.ts wires each to its module. */
export type Handlers = {
  goto(stage: Stage): void;
  consent(given: boolean, method: "tap" | "voice"): void;
  askConsent(): void;
  deleteItem(section: string, id: string): void;
  startEdit(id: string, field: string | null): void;
  editRx(id: string, field: string, value: string): void;
  editDiagnosis(id: string, value: string): void;
  flagAction(rxId: string, flag: Flag, option: string): void;
  addAllergy(allergy: string): void;
  setSpeaker(s: State["speaker"]): void;
  processTalk(): void;
  readBack(): void;
  answer(a: "yes" | "no"): void;
  skipReadBack(): void;
  stopReadBack(): void;
  /** Resolves true once the visit is confirmed and locked. */
  confirm(): Promise<boolean>;
  play(lang: string): void;
  retryInstructions(lang: string): void;
  print(doc: string): void;
  nextPatient(): void;
  lastVisit(): void;
  repeatRx(): void;
  send(channel: "whatsapp" | "sms" | "copy", phone: string): void;
};
