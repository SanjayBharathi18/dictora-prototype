import type { ViewCtx } from "../ctx.ts";
import { comingSoon } from "./coming-soon.ts";

/**
 * `#/record-visit`: she records a visit elsewhere (with the doctor's yes) and gets a labelled summary. Built
 * by CH-11; a stub until then (CH-09 scaffold).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  await comingSoon(ctx, "me.tile.recordVisit", "mic");
}
