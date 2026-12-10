import type { ViewCtx } from "../ctx.ts";
import { comingSoon } from "./coming-soon.ts";

/**
 * `#/share`: she shares her record with a doctor (QR and code), and sees who opened it. Built by CH-10; a
 * stub until then (CH-09 scaffold).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  await comingSoon(ctx, "me.tile.share", "share");
}
