import { ApiErr } from "../../lib/api.ts";
import { createChunkRecorder, transcribe, type ChunkRecorder } from "../../voice/cloud.ts";
import { createSttFallback } from "../../voice/stt-fallback.ts";
import { createRecognizer, speechRecognitionAvailable, startLevelMeter } from "../../voice/webspeech.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type { SttKind } from "../../../shared/schemas/sources.ts";

/**
 * Her recording of a visit, in the browser (CH-11.R4.2, R4.3). The microphone's words become lines (cloud
 * speech in chunks, else the browser's own recognition, else what she types), and a queue sends them to
 * the server in numbered batches while she records. Audio never leaves this page except as chunks to
 * `/api/speech/transcribe`, which keeps nothing.
 */

export type QueuedLine = { text: string; english: string | null };
export type QueueState = { pending: number; sent: number; failing: boolean; closed: boolean };

/** One utterance is at most 2,000 characters (`SpokenLine`): a longer one is cut, never refused. */
export const MAX_LINE_CHARS = 2000;
/** A batch stays well under the server's 64 KB body limit. */
export const MAX_BATCH_BYTES = 24_000;
export const MAX_BATCH_LINES = 50;

const bytes = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length;

/** A refusal that sending again can't fix: closed, too long, not hers, not valid. A busy or lost network is retried. */
export function isFatal(err: unknown): boolean {
  return (
    err instanceof ApiErr && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429
  );
}

/**
 * Lines in, numbered batches out, one request at a time, in order. A failed batch is sent again with the
 * same number (the server keeps it once), after 1, 2, 4, … up to 10 seconds. A fatal refusal closes the
 * queue. `flush()` resolves when everything was sent, or the queue closed.
 */
export function createLineQueue(o: {
  send: (seq: number, stt: SttKind, lines: QueuedLine[]) => Promise<unknown>;
  onState?: (s: QueueState) => void;
  maxLines?: number;
  maxBytes?: number;
  sleep?: (ms: number) => Promise<void>;
}) {
  const maxLines = o.maxLines ?? MAX_BATCH_LINES;
  const maxBytes = o.maxBytes ?? MAX_BATCH_BYTES;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const waiting: { line: QueuedLine; stt: SttKind }[] = [];
  let current: { seq: number; stt: SttKind; lines: QueuedLine[] } | null = null;
  let seq = 0;
  let sent = 0;
  let failing = false;
  let closed = false;
  let fatal: unknown = null;
  let running = false;
  let idle: (() => void)[] = [];

  const state = (): QueueState => ({
    pending: waiting.length + (current?.lines.length ?? 0),
    sent,
    failing,
    closed,
  });
  const emit = () => o.onState?.(state());

  /** The next batch: lines heard the same way, up to the count and size limits (at least one line). */
  const take = () => {
    const stt = waiting[0]!.stt;
    const lines: QueuedLine[] = [];
    while (waiting.length && waiting[0]!.stt === stt && lines.length < maxLines) {
      const next = [...lines, waiting[0]!.line];
      if (lines.length && bytes(next) > maxBytes) break;
      lines.push(waiting.shift()!.line);
    }
    return { seq: ++seq, stt, lines };
  };

  const pump = async () => {
    if (running) return;
    running = true;
    let attempt = 0;
    try {
      while (!closed && (current || waiting.length)) {
        current ??= take();
        try {
          await o.send(current.seq, current.stt, current.lines);
          sent += current.lines.length;
          current = null;
          attempt = 0;
          failing = false;
        } catch (err) {
          if (isFatal(err)) {
            closed = true;
            fatal = err;
            break;
          }
          failing = true;
          emit();
          await sleep(Math.min(10_000, 1000 * 2 ** attempt++));
        }
        emit();
      }
    } finally {
      running = false;
      emit();
      const done = idle;
      idle = [];
      done.forEach((r) => r());
    }
  };

  return {
    push(line: QueuedLine, stt: SttKind): void {
      const text = line.text.trim().slice(0, MAX_LINE_CHARS);
      if (!text || closed) return;
      const english = line.english?.trim().slice(0, MAX_LINE_CHARS) || null;
      waiting.push({ line: { text, english: english === text ? null : english }, stt });
      emit();
      void pump();
    },
    /** Resolves when every line was sent, or the queue closed (see `error`). */
    flush(): Promise<void> {
      if (!running && (closed || (!current && !waiting.length))) return Promise.resolve();
      return new Promise((resolve) => idle.push(resolve));
    },
    get state(): QueueState {
      return state();
    },
    /** Why the queue closed, if it did. */
    get error(): unknown {
      return fatal;
    },
  };
}

export type Ear = "cloud" | "browser" | "none";
export type MicTrouble = "blocked" | "nomic" | "busy" | "insecure" | "unheard" | "unsupported" | "switched";

/** Her words for each trouble: keys of the p4sources dictionary (read with `tt()`). */
export const TROUBLE_KEY: Record<MicTrouble, string> = {
  blocked: "record.micBlocked",
  nomic: "record.noMic",
  busy: "record.micBusy",
  insecure: "record.insecure",
  unheard: "record.unheard",
  unsupported: "record.unsupported",
  switched: "record.switched",
};

/** Why the microphone did not start, as one of her words for it. */
export function micTrouble(err: unknown): MicTrouble {
  if (globalThis.isSecureContext === false) return "insecure";
  const name = typeof err === "string" ? err : (err as { name?: unknown } | null)?.name;
  if (name === "NotAllowedError" || name === "SecurityError" || name === "not-allowed") return "blocked";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "nomic";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  return "nomic";
}

/**
 * The microphone for a whole visit: cloud speech in chunks when the server has it, else the browser's
 * continuous recognition. Cloud trouble (a limit, an outage) moves to the browser's recognition at once,
 * keeping every line so far; with neither, the ear is "none" and she types.
 */
export function createVisitRecorder(o: {
  lang: LangCode;
  cloud: boolean;
  onLine: (line: QueuedLine, stt: SttKind) => void;
  onInterim: (text: string) => void;
  onLevel: (v: number) => void;
  onEar: (ear: Ear) => void;
  onTrouble: (t: MicTrouble) => void;
  /** Chunks still being heard by cloud speech. */
  onBusy?: (n: number) => void;
}) {
  const fallback = createSttFallback();
  let ear: Ear = o.cloud ? "cloud" : speechRecognitionAvailable() ? "browser" : "none";
  let chunks: ChunkRecorder | null = null;
  let recognizer: ReturnType<typeof createRecognizer> | null = null;
  let stopLevel: (() => void) | null = null;
  let queue: Promise<void> = Promise.resolve();
  let inflight = 0;
  let on = false;
  /** Resolves a stop() waiting for the browser's last words (they arrive after stop, before its end). */
  let ended: (() => void) | null = null;

  const setEar = (e: Ear) => {
    ear = e;
    o.onEar(e);
  };

  const startBrowser = () => {
    if (!speechRecognitionAvailable()) {
      o.onTrouble("unsupported");
      setEar("none");
      return;
    }
    setEar("browser");
    stopLevel = startLevelMeter(o.onLevel);
    recognizer = createRecognizer(o.lang, true, {
      onInterim: (t) => o.onInterim(t),
      onFinal: (t) => {
        o.onInterim("");
        o.onLine({ text: t, english: null }, "browser");
      },
      onError: (code, raw) => {
        if (code === "not-allowed") o.onTrouble("blocked");
        else if (raw === "audio-capture") o.onTrouble("nomic");
        else if (raw === "language-not-supported" || code === "unsupported") o.onTrouble("unsupported");
        else if (code === "network") o.onTrouble("unheard");
      },
      onEnd: () => {
        ended?.();
        // It gave up (no microphone, too many restarts): she can still type.
        if (on && recognizer && !recognizer.active) {
          stopLevel?.();
          stopLevel = null;
          recognizer = null;
          setEar("none");
        }
      },
    });
    recognizer.start();
  };

  const toBrowser = () => {
    const rec = chunks;
    chunks = null;
    void rec?.stop();
    o.onTrouble("switched");
    if (on) startBrowser();
  };

  const startCloud = async () => {
    setEar("cloud");
    const rec = createChunkRecorder({
      silenceMs: 1000,
      // A chunk at least every 12 s, so her words appear while she talks (as the consult does).
      maxChunkMs: 12_000,
      onLevel: o.onLevel,
      onChunk: (wav) => {
        inflight++;
        o.onBusy?.(inflight);
        const job = transcribe(wav, o.lang, "conversation");
        queue = queue
          .then(() =>
            job.then(
              (t) => {
                fallback.succeeded();
                const text = (t.text || t.english).trim();
                const english = t.english?.trim() || null;
                if (text) o.onLine({ text, english: english && english !== text ? english : null }, "cloud");
              },
              (err: unknown) => {
                if (ear === "cloud" && fallback.failed(err)) toBrowser();
              },
            ),
          )
          .catch(() => undefined)
          .finally(() => {
            inflight--;
            o.onBusy?.(inflight);
          });
      },
    });
    chunks = rec;
    try {
      await rec.start();
    } catch (err) {
      if (chunks !== rec) return;
      chunks = null;
      o.onTrouble(micTrouble(err));
      setEar("none");
    }
  };

  return {
    async start(): Promise<void> {
      on = true;
      if (ear === "cloud") await startCloud();
      else if (ear === "browser") startBrowser();
      else {
        o.onTrouble("unsupported");
        setEar("none");
      }
    },
    /** Stops the microphone; waits for the words still being heard (the last chunk). */
    async stop(): Promise<void> {
      on = false;
      const rec = chunks;
      chunks = null;
      await rec?.stop();
      const r = recognizer;
      recognizer = null;
      if (r) {
        await new Promise<void>((resolve) => {
          ended = resolve;
          r.stop();
          setTimeout(resolve, 1500);
        });
        ended = null;
      }
      stopLevel?.();
      stopLevel = null;
      o.onLevel(0);
      o.onInterim("");
      await queue;
    },
    get ear(): Ear {
      return ear;
    },
  };
}
