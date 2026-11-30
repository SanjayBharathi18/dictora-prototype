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
): Promise<{ spoken: boolean }> {
  // English read-back stays on the instant local voice when one exists.
  const local = await voiceFor(lang);
  if (cloudTts && !(lang.startsWith("en") && local)) {
    if (await speakCloud(text, lang, opts)) return { spoken: true };
  }
  if (!ttsAvailable() || !local) return { spoken: false };
  speechSynthesis.cancel();
  speakingNow = true;
  try {
    for (const part of chunks(text)) {
      if (opts.signal?.aborted) break;
      await new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(part);
        u.voice = local;
        u.lang = local.lang;
        u.rate = opts.rate ?? 0.95;
        const timer = setTimeout(resolve, Math.max(4000, part.length * 140));
        const finish = () => {
          clearTimeout(timer);
          resolve();
        };
        u.onend = finish;
        u.onerror = finish;
        opts.signal?.addEventListener("abort", () => {
          speechSynthesis.cancel();
          finish();
        });
        speechSynthesis.speak(u);
      });
    }
  } finally {
    speakingNow = false;
  }
  return { spoken: true };
}

async function speakCloud(
  text: string,
  lang: string,
  opts: { rate?: number; signal?: AbortSignal },
): Promise<boolean> {
  const token = ++stopToken;
  let audios: string[];
  try {
    const res = await fetch("/api/speech/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 3000), lang }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return false;
    audios = ((await res.json()) as { audios: string[] }).audios;
  } catch {
    return false;
  }
  if (!audios.length) return false;
  speakingNow = true;
  try {
    for (const b64 of audios) {
      if (token !== stopToken || opts.signal?.aborted) break;
      await new Promise<void>((resolve) => {
        const a = new Audio(`data:audio/wav;base64,${b64}`);
        current = a;
        a.playbackRate = Math.min(1.1, Math.max(0.8, (opts.rate ?? 1) + 0.05));
        a.onended = () => resolve();
        a.onerror = () => resolve();
        a.onpause = () => resolve();
        opts.signal?.addEventListener("abort", () => a.pause());
        a.play().catch(() => resolve());
      });
    }
  } finally {
    current = null;
    speakingNow = false;
  }
  return true;
}
