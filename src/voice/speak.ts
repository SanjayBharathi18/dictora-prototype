/**
 * speak(): one seam for voice output. Uses the cloud voice (natural Indian-language
 * speech, served by /api/speech/speak) when the server has it, and the browser's
 * speechSynthesis otherwise. Never call while a microphone is open.
 */
let voicesReady: Promise<SpeechSynthesisVoice[]> | null = null;
let cloudTts = false;
let current: HTMLAudioElement | null = null;
let stopToken = 0;
/** The voice is paused by its play button: the play loops wait instead of moving on. */
let paused = false;

/*
 * Every play button on the site plays and pauses with the same tap. The button that started a voice
 * shows a pause icon while it plays and a play icon while paused; a tap on it pauses or resumes, and when the
 * voice ends the button is as it was. A play button is one that shows the volume or play icon (icon() in
 * src/lib/dom.ts) or carries `data-play`. A button that swaps in its own stop or mute icon while playing keeps
 * doing its own thing. Other buttons that start speech (a mic that reads a prompt first) are left alone.
 */
const PLAY_ICONS = new Set(["volume", "play"]);
const OWN_STOP_ICONS = new Set(["stop", "mute"]);
const SVG_NS = "http://www.w3.org/2000/svg";
/* The pause and play shapes: Material Symbols, filled, in the 0 -960 960 960 box of icon() in src/lib/dom.ts. */
const SHAPES: Record<"pause" | "play", string> = {
  pause:
    "M615-200q-24.75 0-42.37-17.63Q555-235.25 555-260v-440q0-24.75 17.63-42.38Q590.25-760 615-760h55q24.75 0 42.38 17.62Q730-724.75 730-700v440q0 24.75-17.62 42.37Q694.75-200 670-200h-55Zm-325 0q-24.75 0-42.37-17.63Q230-235.25 230-260v-440q0-24.75 17.63-42.38Q265.25-760 290-760h55q24.75 0 42.38 17.62Q405-724.75 405-700v440q0 24.75-17.62 42.37Q369.75-200 345-200h-55Z",
  play: "M320-258v-450q0-14 9-22t21-8q4 0 8 1t8 3l354 226q7 5 10.5 11t3.5 14q0 8-3.5 14T720-458L366-232q-4 2-8 3t-8 1q-12 0-21-8t-9-22Z",
};

type Owner = {
  btn: HTMLElement;
  token: number;
  /** What re-finds the button when its view draws it again while the voice plays. */
  key: string;
  /** The button's own icon, put back when the voice ends; `shown` stands in for it meanwhile. */
  original: SVGElement | null;
  shown: SVGElement | null;
  pressed: string | null;
};
let owner: Owner | null = null;
let lastPress: { btn: HTMLElement; key: string; at: number } | null = null;
let watcher: MutationObserver | null = null;

function iconOf(btn: Element): SVGElement | null {
  return btn.querySelector<SVGElement>("svg[data-icon]") ?? btn.querySelector<SVGElement>("svg");
}

const nameOf = (btn: Element): string => iconOf(btn)?.dataset["icon"] ?? "";

function playButtonOf(target: EventTarget | null): HTMLElement | null {
  const btn = target instanceof Element ? target.closest<HTMLElement>("button, [role='button']") : null;
  if (!btn || btn.hasAttribute("disabled")) return null;
  if (btn.hasAttribute("data-play")) return btn;
  return PLAY_ICONS.has(nameOf(btn)) ? btn : null;
}

const keyOf = (btn: HTMLElement): string =>
  btn.dataset["play"] ||
  `${btn.getAttribute("aria-label") ?? btn.textContent?.trim() ?? ""}|${btn.className}|${btn.closest("[id]")?.id ?? ""}`;

/** The icon's pause or play shape. */
function draw(svg: SVGElement, kind: "pause" | "play"): void {
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", SHAPES[kind]);
  svg.replaceChildren(path);
}

function paint(): void {
  if (!owner) return;
  const { btn, shown } = owner;
  btn.dataset["voice"] = paused ? "paused" : "playing";
  if (shown) draw(shown, paused ? "play" : "pause");
  if (owner.pressed === null) btn.setAttribute("aria-pressed", paused ? "false" : "true");
}

function adopt(btn: HTMLElement, token: number, key = keyOf(btn)): void {
  const icon = iconOf(btn);
  // A button that shows its own stop or mute icon while playing keeps it; others get the pause icon.
  const original = icon && !OWN_STOP_ICONS.has(icon.dataset["icon"] ?? "") ? icon : null;
  const shown = original ? (original.cloneNode(false) as SVGElement) : null;
  if (original && shown) {
    shown.dataset["voiceIcon"] = "";
    original.replaceWith(shown);
  }
  owner = { btn, token, key, original, shown, pressed: btn.getAttribute("aria-pressed") };
  paint();
}

function release(token?: number): void {
  if (!owner || (token !== undefined && owner.token !== token)) return;
  const { btn, original, shown, pressed } = owner;
  delete btn.dataset["voice"];
  if (original && shown?.isConnected) shown.replaceWith(original);
  if (pressed === null) btn.removeAttribute("aria-pressed");
  else btn.setAttribute("aria-pressed", pressed);
  owner = null;
  watcher?.disconnect();
  watcher = null;
}

/** A view that draws its button again while the voice plays: the new button takes over the play state. */
function watchForRedraw(): void {
  if (watcher || typeof MutationObserver === "undefined") return;
  watcher = new MutationObserver(() => {
    if (!owner || owner.btn.isConnected) return;
    const again = findByKey(owner.key);
    if (again) adopt(again, owner.token, owner.key);
  });
  watcher.observe(document.body, { childList: true, subtree: true });
}

/** The play button on the page now with this key: a view may have drawn it again since it was tapped. */
function findByKey(key: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>("button, [role='button']")].find(
      (b) => playButtonOf(b) === b && keyOf(b) === key,
    ) ?? null
  );
}

/** Pauses the voice a play button started; resumeSpeaking() goes on from there. */
function pauseSpeaking(): void {
  if (paused) return;
  paused = true; // before pause(): the cloud loop must read this pause as a pause, not the end
  if (current) current.pause();
  else if (ttsAvailable()) speechSynthesis.pause();
  paint();
}

function resumeSpeaking(): void {
  if (!paused) return;
  paused = false;
  if (current) void current.play().catch(() => undefined);
  else if (ttsAvailable()) speechSynthesis.resume();
  paint();
}

if (typeof document !== "undefined") {
  document.addEventListener(
    "click",
    (e) => {
      const btn = playButtonOf(e.target);
      if (!btn) return;
      const own = OWN_STOP_ICONS.has(nameOf(btn));
      if (owner && owner.btn === btn && !own) {
        // The same button again: pause or resume, and the view's own handler does not start it over.
        e.preventDefault();
        e.stopImmediatePropagation();
        if (paused) resumeSpeaking();
        else pauseSpeaking();
        return;
      }
      lastPress = { btn, key: keyOf(btn), at: Date.now() };
    },
    true,
  );
}

export function configureVoice(opts: { cloudTts: boolean }): void {
  cloudTts = opts.cloudTts;
}

function ttsAvailable(): boolean {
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

async function voiceFor(lang: string): Promise<SpeechSynthesisVoice | null> {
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

/** The browser lets a page speak only after a tap on it; until then, she taps Play. */
export function mayAutoSpeak(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : false;
}

/** True when this device can speak `lang` (cloud voice or an installed browser voice). */
export async function canSpeak(lang: string): Promise<boolean> {
  return cloudTts || (await voiceFor(lang)) !== null;
}

export type SpeakResult = {
  /** Some of it was heard (or the device gave no sign either way). */
  spoken: boolean;
  /** The browser refused to play sound: nobody has clicked this page yet. */
  blocked?: boolean;
  /** stopSpeaking(), a newer speak() or the signal ended it before any sound. */
  stopped?: boolean;
};

/** Ends all voice output now, including a speak() still waiting for its voice or audio. */
export function stopSpeaking(): void {
  stopToken++;
  paused = false; // before pause(): the cloud loop reads this pause as the end
  if (ttsAvailable()) {
    if (speechSynthesis.paused) speechSynthesis.resume(); // a paused synth would hold the next voice too
    speechSynthesis.cancel();
  }
  current?.pause();
  current = null;
  release();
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
  // The play button tapped just before (it may have waited for a translation): it becomes the pause button.
  const press =
    lastPress && Date.now() - lastPress.at < 10_000
      ? lastPress.btn.isConnected
        ? lastPress.btn
        : findByKey(lastPress.key) // the view drew its buttons again on the tap (the share page does)
      : null;
  lastPress = null;
  // One voice at a time. Each call holds a token: stopSpeaking() or a newer speak() ends it
  // between sentences, and while it still waits for a voice or the cloud audio.
  stopSpeaking();
  const token = stopToken;
  if (press) {
    adopt(press, token);
    watchForRedraw();
  }
  try {
    return await play(text, lang, opts, token);
  } finally {
    release(token);
  }
}

async function play(
  text: string,
  lang: string,
  opts: { rate?: number; signal?: AbortSignal },
  token: number,
): Promise<SpeakResult> {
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
  let heard = false;
  let blocked = false;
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
        clearInterval(timer);
        opts.signal?.removeEventListener("abort", onAbort);
        resolve();
      };
      // A safety end for a voice that never says it ended; it waits while the voice is paused.
      let left = Math.max(4000, part.length * 140);
      const timer = setInterval(() => {
        if (!paused && (left -= 250) <= 0) finish();
      }, 250);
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
        a.onpause = () => {
          if (!paused) done(); // the play button's pause waits; any other pause (stop, abort) ends it
        };
        opts.signal?.addEventListener("abort", onAbort, { once: true });
        a.play().then(
          () => (heard = true),
          (err: unknown) => {
            // Autoplay rules: no click on this page yet. Nothing was heard.
            if (err instanceof DOMException && err.name === "NotAllowedError") blocked = true;
            done();
          },
        );
      });
    }
  } finally {
    if (token === stopToken) current = null;
  }
  // Audio the browser could not play at all: let the browser voice try.
  return result(heard, blocked, stopped()) ?? (heard ? { spoken: true } : null);
}
