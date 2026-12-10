import { toast } from "./toast.ts";

/**
 * Refreshes a board every `ms`. While the server can't be reached it says so once, not every
 * 10 s, and says when the board is up to date again (BUG-049).
 */
export function autoRefresh(load: () => Promise<void>, ms = 10_000): void {
  let failing = false;
  setInterval(() => {
    load().then(
      () => {
        if (!failing) return;
        failing = false;
        toast("Back online — the board is up to date.");
      },
      () => {
        if (failing) return;
        failing = true;
        toast("Can't reach Dictora. The board refreshes by itself when it is back.", { tone: "warn" });
      },
    );
  }, ms);
}
