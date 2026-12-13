import { ApiErr } from "../lib/api.ts";
import { createVoiceGate } from "./level.ts";

/**
 * Cloud speech in the browser: record the microphone, cut it into short WAV
 * chunks at natural pauses, and send each chunk to /api/speech/transcribe.
 * The server holds the key and returns the original words plus English.
 */

/** One person's turn in a clip, as the server heard it: who, their relation if a companion, the words. */
type HeardTurn = {
  speaker: "doctor" | "patient" | "companion" | "unknown";
  label: string | null;
  lang: string;
  text: string;
  english: string;
};

/** `turns` splits the clip by voice when the server could tell (the model heard it); else it is absent or one line. */
export type Transcript = { text: string; english: string; lang: string; turns?: HeardTurn[] };
export type SttMode = "conversation" | "dictation";

const TARGET_RATE = 16_000;
const FRAME = 4096;

/**
 * How long one chunk may take. Results are shown in order, so a slow chunk held back all the text
 * after it, and the stop, for up to 25 s. A conversation chunk is heard and translated,
 * so it gets longer.
 */
export const CHUNK_TIMEOUT_MS: Record<SttMode, number> = { dictation: 10_000, conversation: 15_000 };

function tookTooLong(): ApiErr {
  return new ApiErr(
    0,
    "timeout",
    "The speech service took too long, so that part was skipped.",
    "Say it again, or type it.",
    {},
  );
}

const isTimeout = (err: unknown) => err instanceof DOMException && err.name === "TimeoutError";

/** `visitId` ties conversation audio to a consult, so the server can check its consent. */
export async function transcribe(
  wav: Blob,
  lang: string,
  mode: SttMode,
  visitId?: string,
  timeoutMs = CHUNK_TIMEOUT_MS[mode],
): Promise<Transcript> {
  const query = new URLSearchParams({ mode, lang });
  if (visitId) query.set("visitId", visitId);
  let res: Response;
  try {
    res = await fetch(`/api/speech/transcribe?${query}`, {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body: wav,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (isTimeout(err)) throw tookTooLong();
    throw new ApiErr(
      0,
      "offline",
      "Can't reach the speech service.",
      "Check the connection and try again.",
      {},
    );
  }
  const json = (await res.json().catch((err: unknown) => {
    if (isTimeout(err)) throw tookTooLong(); // the deadline also covers reading the reply
    return {};
  })) as Record<string, unknown>;
  if (!res.ok) {
    const e = (json["error"] ?? {}) as Record<string, unknown>;
    throw new ApiErr(
      res.status,
      String(e["code"] ?? "error"),
      String(e["message"] ?? "Speech failed."),
      String(e["hint"] ?? "Try again."),
      e,
    );
  }
  return json as unknown as Transcript;
}

export type ChunkRecorderOptions = {
  onChunk: (wav: Blob, info: { ms: number }) => void;
  onLevel?: (v: number) => void;
  /** A frame of speech (not background noise): keeps an auto-stop timer from firing. */
  onSpeech?: () => void;
  /** Cut a chunk after this much silence following speech. */
  silenceMs?: number;
  /** Never cut a chunk shorter than this. */
  minChunkMs?: number;
  /** Hard cap; the speech service accepts up to 30 s per request. */
  maxChunkMs?: number;
};

export type ChunkRecorder = {
  start(): Promise<void>;
  /** Stops the mic and flushes the last chunk (if it has speech). */
  stop(): Promise<void>;
  readonly active: boolean;
};

export function createChunkRecorder(opts: ChunkRecorderOptions): ChunkRecorder {
  const silenceMs = opts.silenceMs ?? 1100;
  const minChunkMs = opts.minChunkMs ?? 1500;
  const maxChunkMs = opts.maxChunkMs ?? 24_000;
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let proc: ScriptProcessorNode | null = null;
  let rate = 48_000;
  let buffers: Float32Array[] = [];
  let samples = 0;
  let voiced = 0;
  let silence = 0;
  // Speech or background: the floor follows the room, so a noisy hall still has pauses.
  let gate = createVoiceGate(35);
  let active = false;
  // stop() can arrive while getUserMedia is still waiting (permission prompt, double click, a timeout).
  // Then the stream must be closed the moment it arrives, never left recording.
  let stopped = false;

  const ms = (n: number) => (n / rate) * 1000;

  function emit(): void {
    if (!buffers.length) return;
    const hadSpeech = ms(voiced) >= 250;
    const all = concat(buffers, samples);
    const total = ms(samples);
    buffers = [];
    samples = 0;
    voiced = 0;
    silence = 0;
    if (hadSpeech) opts.onChunk(encodeWav(downsample(all, rate, TARGET_RATE), TARGET_RATE), { ms: total });
  }

  function onAudio(e: AudioProcessingEvent): void {
    const data = new Float32Array(e.inputBuffer.getChannelData(0));
    let sum = 0;
    for (const x of data) sum += x * x;
    const rms = Math.sqrt(sum / data.length);
    opts.onLevel?.(Math.min(1, rms * 8));
    const speaking = gate.isSpeech(rms);
    if (speaking) opts.onSpeech?.();
    buffers.push(data);
    samples += data.length;
    if (speaking) {
      voiced += data.length;
      silence = 0;
    } else silence += data.length;

    if (voiced === 0 && ms(samples) > 1500) {
      // Only silence so far: keep a short pre-roll so the first word is not clipped.
      while (buffers.length > 2) samples -= buffers.shift()!.length;
      return;
    }
    const len = ms(samples);
    if (len >= maxChunkMs || (voiced > 0 && ms(silence) >= silenceMs && len >= minChunkMs)) emit();
  }

  return {
    async start() {
      if (active || stopped) return;
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      if (stopped) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      ctx = new AudioContext();
      rate = ctx.sampleRate;
      gate = createVoiceGate(Math.round((3 * rate) / FRAME)); // about 3 s of frames
      const src = ctx.createMediaStreamSource(stream);
      proc = ctx.createScriptProcessor(FRAME, 1, 1);
      proc.onaudioprocess = onAudio;
      src.connect(proc);
      proc.connect(ctx.destination);
      active = true;
    },
    async stop() {
      stopped = true;
      if (!active) return;
      active = false;
      if (proc) proc.onaudioprocess = null;
      proc?.disconnect();
      stream?.getTracks().forEach((t) => t.stop());
      await ctx?.close().catch(() => undefined);
      opts.onLevel?.(0);
      emit();
      stream = null;
      ctx = null;
      proc = null;
    },
    get active() {
      return active;
    },
  };
}

/** Record one short answer (consent, yes/no, a command) and transcribe it. */
export function listenOnceCloud(
  lang: string,
  timeoutMs: number,
  opts: {
    mode?: SttMode;
    onLevel?: (v: number) => void;
    onStatus?: (s: string) => void;
    /** Abort = cancel: the mic closes and nothing is transcribed. */
    signal?: AbortSignal;
    /** The speech service failed (the answer is still null), so the caller can fall back. */
    onError?: (err: unknown) => void;
    /** The microphone did not start: not a speech-service failure, so no fallback. */
    onMicError?: (err: unknown) => void;
  } = {},
): Promise<Transcript | null> {
  return new Promise((resolve) => {
    let done = false;
    let got: Blob | null = null;
    const rec = createChunkRecorder({
      silenceMs: 900,
      minChunkMs: 300,
      maxChunkMs: 15_000,
      onLevel: opts.onLevel,
      onChunk: (wav) => {
        if (got) return;
        got = wav;
        void finish();
      },
    });
    const timer = window.setTimeout(() => void finish(), timeoutMs);
    const cancel = () => {
      got = null;
      void finish();
    };
    async function finish(): Promise<void> {
      if (done) return;
      done = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", cancel);
      await rec.stop();
      if (!got || opts.signal?.aborted) return resolve(null);
      opts.onStatus?.("Transcribing…");
      try {
        resolve(await transcribe(got, lang, opts.mode ?? "conversation"));
      } catch (err) {
        opts.onError?.(err);
        resolve(null);
      }
    }
    if (opts.signal?.aborted) return cancel();
    opts.signal?.addEventListener("abort", cancel, { once: true });
    rec.start().catch((err: unknown) => {
      done = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", cancel);
      opts.onMicError?.(err);
      resolve(null);
    });
  });
}

function concat(parts: Float32Array[], total: number): Float32Array {
  const out = new Float32Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function downsample(input: Float32Array, from: number, to: number): Float32Array {
  if (from <= to) return input;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j]!;
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

function encodeWav(pcm: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]!));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
