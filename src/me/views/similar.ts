import type { ViewCtx } from "../ctx.ts";
import { comingSoon } from "./coming-soon.ts";

/**
 * `#/similar`: de-identified, consented stories of people with a similar condition. Built by CH-15; a stub
 * until then (CH-09 scaffold).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  await comingSoon(ctx, "me.tile.similar", "handshake");
}
