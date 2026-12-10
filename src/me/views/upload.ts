import type { ViewCtx } from "../ctx.ts";
import { comingSoon } from "./coming-soon.ts";

/**
 * `#/upload`: she adds a report or prescription from another hospital (photo or PDF), read by AI and
 * labelled so. Built by CH-11; a stub until then (CH-09 scaffold).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  await comingSoon(ctx, "me.tile.upload", "upload");
}
