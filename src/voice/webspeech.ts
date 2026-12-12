type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
};
type SREvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence: number } }>;
};

function ctor(): (new () => SR) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechRecognitionAvailable(): boolean {
  return ctor() !== null;
}

export type RecognizerEvents = {
  onInterim?: (text: string) => void;
  onFinal?: (text: string, confidence: number | null) => void;
  onError?: (code: "not-allowed" | "no-speech" | "network" | "unsupported" | "other", raw: string) => void;
  onEnd?: () => void;
};

export function createRecognizer(lang: string, continuous: boolean, ev: RecognizerEvents) {
  const C = ctor();
  let rec: SR | null = null;
  let active = false;
  let lastError: string | null = null;
  let restarts: number[] = [];

  const startOne = () => {
    if (!C) return;
    rec = new C();
    rec.lang = lang;
    rec.continuous = continuous;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        const t = r[0].transcript.trim();
        if (r.isFinal) {
          if (t)
            ev.onFinal?.(t, Number.isFinite(r[0].confidence) && r[0].confidence > 0 ? r[0].confidence : null);
        } else interim += t + " ";
      }
      ev.onInterim?.(interim.trim());
    };
    rec.onerror = (e) => {
      lastError = e.error;
      const code =
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "not-allowed"
          : e.error === "no-speech"
            ? "no-speech"
            : e.error === "network"
              ? "network"
              : "other";
      if (code === "not-allowed") active = false;
      if (code !== "no-speech") ev.onError?.(code, e.error);
    };
    rec.onend = () => {
      // Keep listening after a silence ("no-speech") or a normal end. Any other error (network, no
      // microphone) fails again at once: stop instead of restarting in a tight loop with a toast
      // each time. Five restarts in 10 s also stops (BUG-047).
      const now = Date.now();
      restarts = restarts.filter((t) => now - t < 10_000);
      const again = lastError === null || lastError === "no-speech";
      lastError = null;
      if (active && continuous && again && restarts.length < 5) {
        restarts.push(now);
        try {
          startOne();
        } catch {
          active = false;
          ev.onEnd?.();
        }
      } else {
        active = false;
        ev.onEnd?.();
      }
    };
    rec.start();
  };

  return {
    start() {
      if (!C) {
        ev.onError?.("unsupported", "no SpeechRecognition");
        return;
      }
      active = true;
      startOne();
    },
    stop() {
      active = false;
      try {
        rec?.stop();
      } catch {
        /* already stopped */
      }
    },
    abort() {
      active = false;
      try {
        rec?.abort();
      } catch {
        /* already stopped */
      }
    },
    get active() {
      return active;
    },
  };
}

export function listenOnce(
  lang: string,
  timeoutMs: number,
  onInterim?: (t: string) => void,
  signal?: AbortSignal,
  /** The microphone was refused (BUG-046). */
  onMicError?: (code: "not-allowed") => void,
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    let latest = "";
    const finish = (v: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      r.abort();
      resolve(v);
    };
    // Cancelled: nothing heard counts, not even an interim result.
    const cancel = () => finish(null);
    const r = createRecognizer(lang, false, {
      onInterim: (t) => {
        latest = t;
        onInterim?.(t);
      },
      onFinal: (t) => finish(t),
      onError: (code) => {
        if (code === "not-allowed") onMicError?.(code);
        finish(latest || null);
      },
      onEnd: () => finish(latest || null),
    });
    const timer = setTimeout(() => finish(latest || null), timeoutMs);
    if (signal?.aborted) return finish(null);
    signal?.addEventListener("abort", cancel, { once: true });
    r.start();
  });
}

export function startLevelMeter(onLevel: (v: number) => void): () => void {
  let stopped = false;
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let raf = 0;
  navigator.mediaDevices
    ?.getUserMedia({ audio: true })
    .then((s) => {
      if (stopped) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(s);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const b of buf) sum += ((b - 128) / 128) ** 2;
        onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
        raf = requestAnimationFrame(tick);
      };
      tick();
    })
    .catch(() => onLevel(0));
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    void ctx?.close();
    onLevel(0);
  };
}
