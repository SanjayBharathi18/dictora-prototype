import { ApiErr } from "../lib/api.ts";

/**
 * Whether cloud speech should give way to the browser mic for the rest of the session: at once on
 * a usage limit (429) or "unavailable" (503), after two failures in a row on other server or
 * network errors. A refused request (other 4xx, such as consent) never switches (BUG-033).
 */
export function createSttFallback() {
  let strikes = 0;
  return {
    succeeded(): void {
      strikes = 0;
    },
    /** True when this failure should switch the session to the browser mic. */
    failed(err: unknown): boolean {
      const status = err instanceof ApiErr ? err.status : 0;
      if (status === 429 || status === 503) return true;
      if (status === 0 || status >= 500) return ++strikes >= 2;
      return false;
    },
  };
}
