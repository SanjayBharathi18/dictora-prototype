import { getPref } from "../lib/prefs.ts";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tones(freqs: number[]): void {
  if (getPref("sound", "on") !== "on") return;
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + 0.01;
  freqs.forEach((f, i) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = "sine";
    o.frequency.value = f;
    const start = t0 + i * 0.07;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(0.12, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
    o.connect(g).connect(a.destination);
    o.start(start);
    o.stop(start + 0.14);
  });
}

export const earcon = {
  start: () => tones([660, 880]),
  stop: () => tones([880, 587]),
  done: () => tones([523, 659, 784]),
};
