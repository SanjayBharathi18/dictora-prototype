import { ApiErr } from "../lib/api.ts";

/**
 * Whether cloud speech should give way to the browser mic for the rest of the session: at once when it
 * is not set up or its key is refused (503); after two failures in a row on a usage limit (429, which
 * passes: the browser mic loses the language mix and the voices, so one busy moment must not cost the
 * session cloud speech), other server errors or the network. A refused request (other 4xx, such
 * as consent) never switches.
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
      if (status === 503) return true;
      if (status === 0 || status === 429 || status >= 500) return ++strikes >= 2;
      return false;
    },
  };
}
