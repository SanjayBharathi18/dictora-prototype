import type { ViewCtx } from "../ctx.ts";
import { comingSoon } from "./coming-soon.ts";

/**
 * `#/nearby`: pharmacies near her that may have her medicines (demo stock and prices), and sending the
 * prescription ahead. Built by CH-14; a stub until then (CH-09 scaffold).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  await comingSoon(ctx, "me.tile.nearby", "mapPin");
}
