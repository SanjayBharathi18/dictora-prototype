export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("aborted", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("aborted", "AbortError"));
    });
  });
}

export async function playWords(
  text: string,
  onInterim: (partial: string) => void,
  opts: { wordsPerSec?: number; signal?: AbortSignal; onLevel?: (v: number) => void } = {},
): Promise<string> {
  const words = text.split(/\s+/);
  const delay = 1000 / (opts.wordsPerSec ?? 4);
  let out = "";
  for (const w of words) {
    out = out ? `${out} ${w}` : w;
    onInterim(out);
    opts.onLevel?.(0.35 + Math.random() * 0.5);
    await wait(delay, opts.signal);
  }
  opts.onLevel?.(0);
  return text;
}
