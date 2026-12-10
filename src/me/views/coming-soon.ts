import { h, icon, replace, type IconName } from "../../lib/dom.ts";
import type { ViewCtx } from "../ctx.ts";

/** A view that a later change builds (CH-10 to CH-15): its title and "Coming soon". */
export async function comingSoon(ctx: ViewCtx, titleKey: string, ic: IconName): Promise<void> {
  replace(
    ctx.el,
    h("h1", {}, icon(ic), " ", ctx.t(titleKey)),
    h(
      "div",
      { class: "card empty" },
      h("p", {}, h("strong", {}, ctx.t("me.comingSoon"))),
      h("p", { class: "muted" }, ctx.t("me.comingSoonNote")),
    ),
  );
}
