import { toast } from "../lib/toast.ts";
import { stopSpeaking } from "../voice/speak.ts";
import type { CommandIntent } from "../../shared/parse/commands.ts";
import type { Audit } from "./audit.ts";
import type { Consent } from "./consent.ts";
import type { Edits } from "./edits.ts";
import { TAB_SECTIONS, type AddedLog } from "./last-added.ts";
import type { ReadBack } from "./readback.ts";
import type { Send } from "./send.ts";
import { adjacentStage, type Stage } from "./stages.ts";
import type { Store } from "./store.ts";
import type { Voice } from "./voice.ts";

/**
 * What the doctor asks for: the voice commands ("Dictora next", "Dictora read back"; each one is
 * audited) and the mic button, which does what the open step needs.
 */
export function createCommands(deps: {
  store: Store;
  audit: Audit;
  voice: Pick<Voice, "micOpen" | "micUsable" | "startMic" | "stopMic" | "speakOut">;
  goto: (stage: Stage) => void;
  edits: Pick<Edits, "editable" | "deleteItem">;
  addedLog: AddedLog;
  /** Writes up the conversation lines not written up yet. */
  writeUp: () => Promise<void>;
  consent: Pick<Consent, "ask" | "asking" | "cancel">;
  readBack: Pick<ReadBack, "run" | "active" | "cancel" | "answer">;
  confirm: () => Promise<boolean>;
  lastVisit: { read: () => Promise<void>; repeatRx: () => void };
  send: Pick<Send, "print" | "playInstructions">;
}) {
  const { store, audit, voice, goto, edits, addedLog, writeUp, consent, readBack, confirm, lastVisit, send } =
    deps;

  async function micToggle(): Promise<void> {
    const s = store.get();
    if (voice.micOpen()) {
      voice.stopMic();
      return;
    }
    if (s.locked) return;
    if (!voice.micUsable()) return;
    stopSpeaking();
    // During the read-back the mic button stops it, as Esc does, instead of opening a second mic
    // while the read-back waits for its answer.
    if (readBack.active()) return readBack.cancel();
    // While the consent question is playing or listening, the mic button cancels it.
    if (s.stage === "consent") return consent.asking() ? consent.cancel() : consent.ask();
    if (s.stage === "done") return;
    if (s.stage === "talk" && !s.visit.consent?.given) {
      toast(
        s.visit.consent
          ? "Recording is off for this patient. Ask again only if they have changed their mind."
          : "Consent first. Ask the patient before recording.",
        { tone: "warn" },
      );
      goto("consent");
      return;
    }
    await voice.startMic(s.stage);
  }

  async function runCommand(cmd: CommandIntent): Promise<void> {
    const s = store.get();
    audit("command", { intent: cmd.intent });
    switch (cmd.intent) {
      case "next": {
        const next = adjacentStage(s.stage, 1); // the tab the doctor was on, before the write-up
        if (s.stage === "talk" && s.segments.length > s.processedSegments) await writeUp();
        if (next) goto(next);
        break;
      }
      case "back": {
        const back = adjacentStage(s.stage, -1);
        if (back) goto(back);
        break;
      }
      case "go":
        goto(cmd.stage);
        break;
      case "stop":
        voice.stopMic();
        break;
      case "listen":
        if (!voice.micOpen()) await micToggle();
        break;
      case "delete_last": {
        if (!edits.editable()) break;
        const target = addedLog.lastIn(TAB_SECTIONS[s.stage] ?? [], s.note);
        if (target) edits.deleteItem(target.section, target.id);
        else toast("Nothing to delete on this tab.");
        break;
      }
      case "delete_row": {
        if (!edits.editable()) break;
        const rx = s.note.plan.rx[cmd.row - 1];
        if (rx) edits.deleteItem("rx", rx.id);
        else toast(`There is no medicine ${cmd.row}.`);
        break;
      }
      case "read_back":
        if (!edits.editable()) break;
        if (s.stage !== "review") goto("review");
        await readBack.run();
        break;
      case "confirm":
        await confirm();
        break;
      case "last_visit":
        await lastVisit.read();
        break;
      case "repeat_rx":
        if (edits.editable()) lastVisit.repeatRx();
        break;
      case "allergies": {
        const a = s.patient.allergies;
        const text = a.length ? `Allergies on file: ${a.join(", ")}.` : "No allergies recorded.";
        toast(text, { tone: a.length ? "danger" : "info" });
        await voice.speakOut(text, "en-IN");
        break;
      }
      case "print":
        if (s.locked) send.print("rx");
        else toast("Confirm the consultation first, then print.");
        break;
      case "play_patient":
        if (s.locked) await send.playInstructions(s.patient.preferredLanguage);
        else toast("Confirm first. Then the instructions are spoken to the patient.");
        break;
      case "send":
        if (s.locked) goto("done");
        else toast("Confirm the prescription first, then send it.");
        break;
      case "start_next":
        location.href = "/doctor/";
        break;
      case "yes":
      case "no":
        // Only an answer to the row being read back counts; a stray "ok" elsewhere confirms nothing.
        if (readBack.active() && s.stage === "review") readBack.answer(cmd.intent);
        break;
      case "repeat":
        if (s.ui.readText) await voice.speakOut(s.ui.readText, "en-IN");
        break;
    }
  }

  return { run: runCommand, micToggle };
}
