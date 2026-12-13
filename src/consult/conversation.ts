import { api } from "../lib/api.ts";
import { toast } from "../lib/toast.ts";
import type { DictationSource } from "../voice/dictation-box.ts";
import { renderTranscript } from "../../shared/demo/script.ts";
import { parseCommand, type CommandIntent } from "../../shared/parse/commands.ts";
import type { AppConfig, LangCode } from "../../shared/schemas/api.ts";
import type { StageName } from "../../shared/schemas/llm.ts";
import type { DictationBoxes } from "./dictation.ts";
import type { Segment, Store } from "./store.ts";
import { transcriptWindows } from "./structure-queue.ts";

/**
 * The doctor–patient conversation on the Q&A step. Lines heard by the mic, dictated or typed are kept
 * with the visit (so a reload shows them), and "Write it up" turns the new ones into the Q&A
 * summary. Recording waits for the patient's consent (docs/safety.md).
 */
export function createConversation(deps: {
  cfg: AppConfig;
  store: Store;
  boxes: Pick<DictationBoxes, "talk">;
  patientLang: () => LangCode;
  /** Typed text that is a voice command ("Dictora next") runs it instead of adding a line. */
  command: (cmd: CommandIntent) => Promise<void>;
  needConsent: () => void;
  structure: (stage: StageName, text: string, source: DictationSource | "webspeech") => Promise<boolean>;
}) {
  const { cfg, store, boxes, patientLang, command, needConsent, structure } = deps;

  function add(seg: Segment, confidence: number | null = null): void {
    const s = store.get();
    store.set({ segments: [...s.segments, seg] });
    void api("POST", `/visits/${s.visit.id}/segments`, [
      {
        stage: "talk",
        speaker: seg.speaker,
        label: seg.label ?? null,
        lang: seg.lang,
        text: seg.text,
        english: seg.english ?? null, // kept, so a reload shows it again
        source:
          seg.source === "scripted" ||
          seg.source === "wispr" ||
          seg.source === "typed" ||
          seg.source === "cloud"
            ? seg.source
            : "webspeech",
        confidence,
        at: seg.at,
      },
    ]).catch(() => undefined);
    const list = document.getElementById("transcript");
    list?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }

  /** Text from the Q&A box: each line is a conversation line, in the patient's language. */
  function onText(text: string, source: DictationSource): void {
    const cmd = parseCommand(text, "conversation");
    if (cmd) return void command(cmd);
    if (!store.get().visit.consent?.given) {
      boxes.talk.textarea.value = text; // keep what was typed
      needConsent();
      return;
    }
    for (const line of talkLines(text)) {
      add({
        speaker: line.speaker ?? store.get().speaker,
        lang: patientLang(),
        text: line.text,
        at: new Date().toISOString(),
        source,
      });
    }
  }

  /** Writes up the lines not written up yet, in windows the server takes in one go. */
  async function writeUp(): Promise<void> {
    const s = store.get();
    const from = s.processedSegments;
    const upTo = s.segments.length;
    const fresh = s.segments.slice(from, upTo);
    if (!fresh.length) {
      toast("Nothing new to write up yet. Record or dictate the conversation first.");
      return;
    }
    // Marked as written up at once, so a second tap can't send the same lines twice. A failed
    // write-up gives its lines back, so "Write it up now" can retry them.
    store.set({ processedSegments: upTo });
    const blocks = fresh.map((x) =>
      renderTranscript([
        { speaker: x.speaker, label: x.label ?? null, lang: x.lang, text: x.text, english: x.english },
      ]),
    );
    const source = cfg.sttProvider === "cloud" ? "cloud" : "webspeech";
    let done = from;
    // The Q&A panel shows the write-up's steps while it runs ("writeup:<lines>").
    const busy = `writeup:${fresh.length}`;
    store.ui({ busy });
    try {
      for (const w of transcriptWindows(blocks)) {
        if (!(await structure("qa", w.text, source))) break;
        done = from + w.end;
      }
    } finally {
      if (store.get().ui.busy === busy) store.ui({ busy: null });
    }
    if (done < upTo && store.get().processedSegments === upTo) store.set({ processedSegments: done });
  }

  return { add, onText, writeUp };
}

/** Lines of typed or dictated conversation. "Dr:" or "Patient:" at the start says who spoke. */
export function talkLines(text: string): { speaker: "doctor" | "patient" | null; text: string }[] {
  return text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^(dr|doctor|pt|patient)\s*[:-]\s*(.*)$/i.exec(line);
      return m
        ? { speaker: /^d/i.test(m[1]!) ? "doctor" : "patient", text: m[2]! }
        : { speaker: null, text: line };
    });
}
