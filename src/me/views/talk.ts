import type { ViewCtx } from "../ctx.ts";
import { comingSoon } from "./coming-soon.ts";

/**
 * `#/talk`: she asks about her own record and medicines by voice; treatment questions go to her doctor.
 * Built by CH-12; a stub until then (CH-09 scaffold).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  await comingSoon(ctx, "me.tile.talk", "message");
}
