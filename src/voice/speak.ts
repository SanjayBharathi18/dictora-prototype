/**
 * speak(): one seam for voice output. Uses the cloud voice (natural Indian-language
 * speech, served by /api/speech/speak) when the server has it, and the browser's
 * speechSynthesis otherwise. Never call while a microphone is open.
 */
let voicesReady: Promise<SpeechSynthesisVoice[]> | null = null;
let speakingNow = false;
let cloudTts = false;
let current: HTMLAudioElement | null = null;
let stopToken = 0;

export function configureVoice(opts: { cloudTts: boolean }): void {
  cloudTts = opts.cloudTts;
}

export function ttsAvailable(): boolean {
  return "speechSynthesis" in window;
}

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!ttsAvailable()) return Promise.resolve([]);
  voicesReady ??= new Promise((resolve) => {
    const now = speechSynthesis.getVoices();
    if (now.length) return resolve(now);
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
  return voicesReady;
}

export async function voiceFor(lang: string): Promise<SpeechSynthesisVoice | null> {
  const voices = await loadVoices();
  const exact = voices.filter((v) => v.lang.replace("_", "-").toLowerCase() === lang.toLowerCase());
  const prefer = (list: SpeechSynthesisVoice[]) =>
    list.find((v) => /google|natural|online/i.test(v.name)) ?? list[0] ?? null;
  if (exact.length) return prefer(exact);
  const base = lang.slice(0, 2).toLowerCase();
  const same = voices.filter((v) => v.lang.toLowerCase().startsWith(base));
  if (same.length) return prefer(same);
  if (base === "en") return prefer(voices.filter((v) => v.lang.toLowerCase().startsWith("en")));
  return null;
}

/** True when this device can speak `lang` (cloud voice or an installed browser voice). */
export async function canSpeak(lang: string): Promise<boolean> {
  return cloudTts || (await voiceFor(lang)) !== null;
}

export function isSpeaking(): boolean {
  return speakingNow;
}

export type SpeakResult = {
  /** Some of it was heard (or the device gave no sign either way). */
  spoken: boolean;
  /** The browser refused to play sound: nobody has clicked this page yet (BUG-037). */
  blocked?: boolean;
  /** stopSpeaking(), a newer speak() or the signal ended it before any sound. */
  stopped?: boolean;
};

/** Ends all voice output now, including a speak() still waiting for its voice or audio (BUG-031). */
export function stopSpeaking(): void {
  stopToken++;
  if (ttsAvailable()) speechSynthesis.cancel();
  current?.pause();
  current = null;
  speakingNow = false;
}

function chunks(text: string): string[] {
  return text
    .split(/(?<=[.!?।\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function speak(
  text: string,
  lang: string,
  opts: { rate?: number; signal?: AbortSignal } = {},
): Promise<SpeakResult> {
  // One voice at a time. Each call holds a token: stopSpeaking() or a newer speak() ends it
  // between sentences, and while it still waits for a voice or the cloud audio (BUG-031).
  stopSpeaking();
  const token = stopToken;
  const stopped = () => token !== stopToken || Boolean(opts.signal?.aborted);
  // English read-back stays on the instant local voice when one exists.
  const local = await voiceFor(lang);
  if (stopped()) return { spoken: false, stopped: true };
  if (cloudTts && !(lang.startsWith("en") && local)) {
    const r = await speakCloud(text, lang, opts, token, stopped);
    if (r) return r;
    if (stopped()) return { spoken: false, stopped: true };
  }
  if (!ttsAvailable() || !local) return { spoken: false };
  speakingNow = true;
  let heard = false;
  let blocked = false;
  try {
    for (const part of chunks(text)) {
      if (stopped() || blocked) break;
      await new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(part);
        u.voice = local;
        u.lang = local.lang;
        u.rate = opts.rate ?? 0.95;
        const onAbort = () => {
          speechSynthesis.cancel();
          finish();
        };
        const finish = () => {
          clearTimeout(timer);
          opts.signal?.removeEventListener("abort", onAbort);
          resolve();
        };
        const timer = setTimeout(finish, Math.max(4000, part.length * 140));
        u.onstart = () => (heard = true);
        u.onend = finish;
        u.onerror = (e) => {
          if (e.error === "not-allowed") blocked = true;
          finish();
        };
        opts.signal?.addEventListener("abort", onAbort, { once: true });
        speechSynthesis.speak(u);
      });
    }
  } finally {
    if (token === stopToken) speakingNow = false;
  }
  return result(heard, blocked, stopped()) ?? { spoken: true };
}

/** What a play loop that heard nothing should report; null when something was heard. */
function result(heard: boolean, blocked: boolean, stopped: boolean): SpeakResult | null {
  if (heard) return null;
  if (blocked) return { spoken: false, blocked: true };
  if (stopped) return { spoken: false, stopped: true };
  return null;
}

/** Plays the cloud voice. Null when there is no audio to play: the caller tries the browser voice. */
async function speakCloud(
  text: string,
  lang: string,
  opts: { rate?: number; signal?: AbortSignal },
  token: number,
  stopped: () => boolean,
): Promise<SpeakResult | null> {
  let audios: string[];
  try {
    const res = await fetch("/api/speech/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 3000), lang }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    audios = ((await res.json()) as { audios: string[] }).audios;
  } catch {
    return null;
  }
  if (!audios.length) return null;
  if (stopped()) return { spoken: false, stopped: true };
  speakingNow = true;
  let heard = false;
  let blocked = false;
  try {
    for (const b64 of audios) {
      if (stopped() || blocked) break;
      await new Promise<void>((resolve) => {
        const a = new Audio(`data:audio/wav;base64,${b64}`);
        current = a;
        a.playbackRate = Math.min(1.1, Math.max(0.8, (opts.rate ?? 1) + 0.05));
        const onAbort = () => a.pause();
        const done = () => {
          opts.signal?.removeEventListener("abort", onAbort);
          resolve();
        };
        a.onended = done;
        a.onerror = done;
        a.onpause = done;
        opts.signal?.addEventListener("abort", onAbort, { once: true });
        a.play().then(
          () => (heard = true),
          (err: unknown) => {
            // Autoplay rules: no click on this page yet. Nothing was heard (BUG-037).
            if (err instanceof DOMException && err.name === "NotAllowedError") blocked = true;
            done();
          },
        );
      });
    }
  } finally {
    if (token === stopToken) {
      current = null;
      speakingNow = false;
    }
  }
  // Audio the browser could not play at all: let the browser voice try.
  return result(heard, blocked, stopped()) ?? (heard ? { spoken: true } : null);
}
