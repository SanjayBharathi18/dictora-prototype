import { toast } from "../lib/toast.ts";
import type { DictationSource } from "../voice/dictation-box.ts";
import { earcon } from "../voice/earcons.ts";
import { stopSpeaking } from "../voice/speak.ts";
import { speechRecognitionAvailable } from "../voice/webspeech.ts";
import { readBackText, rxDisplayName } from "../../shared/clinical/readback.ts";
import { parseYesNo } from "../../shared/parse/commands.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { StageName } from "../../shared/schemas/llm.ts";
import type { Audit } from "./audit.ts";
import type { Dock } from "./dock.ts";
import type { Edits } from "./edits.ts";
import type { Stage } from "./stages.ts";
import type { Store } from "./store.ts";
import type { Voice } from "./voice.ts";

/**
 * The read-back (hard rule 3): each medicine is read aloud and the doctor says yes or no, or taps
 * Correct or Change. A missing field is asked for by voice; an allergy stops the read-back. Skipping it
 * is allowed and audited.
 */
export function createReadBack(deps: {
  cfg: AppConfig;
  store: Store;
  dock: Dock;
  voice: Pick<Voice, "stopMic" | "speakOut" | "hear">;
  audit: Audit;
  edits: Pick<Edits, "mutate">;
  goto: (stage: Stage) => void;
  /** Files a missing field said during the read-back into its row. */
  structure: (stage: StageName, text: string, source: DictationSource | "webspeech") => Promise<boolean>;
}) {
  const { cfg, store, dock, voice, audit, edits, goto, structure } = deps;

  let pendingAnswer: ((a: "yes" | "no") => void) | null = null;
  let readingBack = false;
  /** The read-back in progress; leaving the Prescription tab cancels it (BUG-038). */
  let readBackAbort: AbortController | null = null;

  function cancelReadBack(): void {
    if (!readBackAbort) return;
    readBackAbort.abort();
    stopSpeaking();
  }

  function skipReadBack(): void {
    edits.mutate((n) => {
      n.readBackSkipped = true;
      for (const r of n.plan.rx) if (r.readBack === "pending") r.readBack = "skipped";
    });
    audit("readback_skip");
    toast("Read-back skipped — this is recorded in the audit log.", { tone: "warn" });
  }

  function waitAnswer(timeoutMs: number, signal: AbortSignal): Promise<"yes" | "no" | null> {
    return new Promise((resolve) => {
      let done = false;
      const listening = new AbortController();
      const finish = (a: "yes" | "no" | null) => {
        if (done) return;
        done = true;
        pendingAnswer = null;
        listening.abort(); // a tap answer closes the mic before the next row is read (BUG-032)
        signal.removeEventListener("abort", cancel);
        resolve(a);
      };
      const cancel = () => finish(null);
      if (signal.aborted) return finish(null);
      signal.addEventListener("abort", cancel, { once: true });
      pendingAnswer = (a) => finish(a);
      if (cfg.sttProvider === "cloud" || speechRecognitionAvailable()) {
        dock.setState("listening", "Say yes / haan — or no", "Or tap ✓ / Change");
        earcon.start();
        void voice.hear("en-IN", timeoutMs, "dictation", listening.signal).then((t) => {
          earcon.stop();
          dock.setState("idle", dock.label("review"), done ? "" : "Tap ✓ Correct or Change");
          const yn = t ? parseYesNo(t) : null;
          if (yn === "yes" || yn === "no") finish(yn);
        });
      }
    });
  }

  async function runReadBack(): Promise<void> {
    if (readingBack) return;
    readingBack = true;
    voice.stopMic();
    const abort = new AbortController();
    readBackAbort = abort;
    const signal = abort.signal;
    try {
      for (let guard = 0; guard < 12 && !signal.aborted; guard++) {
        const s = store.get();
        const idx = s.note.plan.rx.findIndex((r) => r.readBack !== "confirmed");
        if (idx < 0) break;
        const rx = s.note.plan.rx[idx]!;
        const text = readBackText(rx, idx);
        store.ui({ readingId: rx.id, readText: text });
        document
          .querySelector(`[data-rx="${rx.id}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
        // A tap on ✓ Correct / Change while the row is read stops the voice and is the answer (BUG-044).
        let tapped: "yes" | "no" | null = null;
        pendingAnswer = (a) => {
          tapped = a;
          stopSpeaking();
        };
        await voice.speakOut(text, "en-IN");
        pendingAnswer = null;
        if (signal.aborted) return;
        if (rx.flags.some((f) => f.kind === "allergy")) {
          toast(`${rxDisplayName(rx)}: allergy warning — remove it or override.`, { tone: "danger" });
          goto("review");
          return;
        }
        if (rx.flags.some((f) => f.kind === "missing_field")) {
          const flag = rx.flags.find((f) => f.kind === "missing_field")!;
          dock.setState("listening", `Say the ${flag.field} for ${rxDisplayName(rx)}`, "");
          let said: string | null = null;
          if (cfg.sttProvider === "cloud" || speechRecognitionAvailable()) {
            earcon.start();
            said = await voice.hear("en-IN", 7000, "dictation", signal);
            earcon.stop();
          }
          dock.setState("idle", dock.label("review"), "");
          if (signal.aborted) return;
          if (said) {
            await structure("plan", `${rx.generic ?? rx.drugSpoken} ${said}`, "webspeech");
            continue;
          }
          store.ui({
            editing: { id: rx.id, field: flag.field === "frequency" ? "pattern" : (flag.field ?? "dose") },
          });
          goto("review");
          toast(`Add the ${flag.field} for ${rxDisplayName(rx)} (type or dictate), then read back again.`, {
            tone: "warn",
          });
          return;
        }
        const ans = tapped ?? (await waitAnswer(5000, signal));
        if (signal.aborted) return;
        if (ans === "yes") {
          edits.mutate((n) => {
            const r = n.plan.rx.find((x) => x.id === rx.id);
            if (r) r.readBack = "confirmed";
          });
          audit("readback_yes");
        } else if (ans === "no") {
          audit("readback_no");
          goto("review");
          store.ui({ editing: { id: rx.id, field: "dose" } });
          toast(`Correct ${rxDisplayName(rx)} — click a cell or dictate “${rx.generic ?? rx.drugSpoken} …”.`);
          return;
        } else {
          return;
        }
      }
      store.ui({ readingId: null, readText: null });
      if (store.get().note.plan.rx.length && !signal.aborted)
        await voice.speakOut("All medicines confirmed. Say confirm to finish.", "en-IN");
    } finally {
      if (readBackAbort === abort) readBackAbort = null;
      readingBack = false;
      pendingAnswer = null;
      store.ui({ readingId: null, readText: null });
    }
  }

  return {
    run: runReadBack,
    cancel: cancelReadBack,
    skip: skipReadBack,
    /** True while a read-back runs. */
    active: (): boolean => readingBack,
    /** A yes or no for the row being read, by tap or by voice. */
    answer: (a: "yes" | "no"): void => pendingAnswer?.(a),
  };
}

export type ReadBack = ReturnType<typeof createReadBack>;
