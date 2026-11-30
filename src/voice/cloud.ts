import { ApiErr } from "../lib/api.ts";

/**
 * Cloud speech in the browser: record the microphone, cut it into short WAV
 * chunks at natural pauses, and send each chunk to /api/speech/transcribe.
 * The server holds the key and returns the original words plus English.
 */

export type Transcript = { text: string; english: string; lang: string };
export type SttMode = "conversation" | "dictation";

const TARGET_RATE = 16_000;

export async function transcribe(wav: Blob, lang: string, mode: SttMode): Promise<Transcript> {
  let res: Response;
  try {
    res = await fetch(`/api/speech/transcribe?mode=${mode}&lang=${encodeURIComponent(lang)}`, {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body: wav,
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new ApiErr(
      0,
      "offline",
      "Can't reach the speech service.",
      "Check the connection and try again.",
      {},
    );
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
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
  let floor = 0.005;
  let active = false;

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
    const threshold = Math.max(0.012, floor * 2.5);
    const speaking = rms > threshold;
    if (!speaking) floor = floor * 0.97 + rms * 0.03;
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
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      ctx = new AudioContext();
      rate = ctx.sampleRate;
      const src = ctx.createMediaStreamSource(stream);
      proc = ctx.createScriptProcessor(4096, 1, 1);
      proc.onaudioprocess = onAudio;
      src.connect(proc);
      proc.connect(ctx.destination);
      active = true;
    },
    async stop() {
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
  opts: { mode?: SttMode; onLevel?: (v: number) => void; onStatus?: (s: string) => void } = {},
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
    async function finish(): Promise<void> {
      if (done) return;
      done = true;
      clearTimeout(timer);
      await rec.stop();
      if (!got) return resolve(null);
      opts.onStatus?.("Transcribing…");
      try {
        resolve(await transcribe(got, lang, opts.mode ?? "conversation"));
      } catch {
        resolve(null);
      }
    }
    rec.start().catch(() => {
      done = true;
      clearTimeout(timer);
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

export function encodeWav(pcm: Float32Array, rate: number): Blob {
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
