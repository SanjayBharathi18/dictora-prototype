/** The p-th percentile (p from 0 to 1) of the values, by nearest rank; 0 for an empty list. */
export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i]!;
}

/** Floor before there is enough sound to measure: a quiet room. */
const QUIET = 0.005;

/**
 * Tells speech from background sound, one audio frame (its RMS level) at a time. The noise floor
 * is the 20th percentile of the last `windowFrames` frames (about 3 s), so it rises with a hall
 * that gets louder: steady crowd noise counts as silence and the pauses between sentences are
 * still found (BUG-040). A few quiet seed values hold the floor low while the window fills.
 */
export function createVoiceGate(windowFrames: number) {
  const ring: number[] = Array.from({ length: Math.min(8, windowFrames) }, () => QUIET);
  return {
    /** Adds this frame to the window; true when it is speech. */
    isSpeech(rms: number): boolean {
      ring.push(rms);
      while (ring.length > windowFrames) ring.shift();
      const floor = percentile(ring, 0.2);
      return rms > Math.max(0.012, floor * 2.2, floor + 0.008);
    },
  };
}
