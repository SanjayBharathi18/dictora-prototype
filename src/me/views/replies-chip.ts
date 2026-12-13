import { h, icon } from "../../lib/dom.ts";
import { ThreadResponse } from "../../../shared/schemas/patient.ts";
import { HOME, parseRoute, routeHref } from "../router.ts";
import { tpOf, unseenReplies } from "./talk-text.ts";
import type { ViewCtx } from "../ctx.ts";

const LINE_ID = "me-replied";

/**
 * "Dr X replied" on home: one row per doctor whose reply she has not opened yet, in
 * the verified tint, opening Ask, which shows the reply and marks it seen. Nothing when there is none or the
 * thread can't load. home.ts calls this after each draw. It goes into an element marked `data-replies` when
 * home has one, else under home's greeting (its first header), else first.
 */
export async function mountRepliesChip(ctx: ViewCtx): Promise<void> {
  const pid = encodeURIComponent(ctx.patient.patientId);
  let messages;
  try {
    const q = `?lang=${encodeURIComponent(ctx.lang)}`;
    messages = ThreadResponse.parse(await ctx.api("GET", `/me/patients/${pid}/thread${q}`)).messages;
  } catch {
    return; // home works without it
  }
  const doctors = [...new Set(unseenReplies(messages).map((m) => m.doctor?.name ?? ""))].filter(Boolean);
  // Home only (she may have moved on while the thread loaded), and once per draw.
  const onHome = parseRoute(location.hash).view === HOME && ctx.el.isConnected;
  if (!doctors.length || !onHome || ctx.el.querySelector(`#${LINE_ID}`)) return;
  const tp = tpOf(ctx.t);
  const line = h(
    "div",
    { id: LINE_ID, class: "sv-replied enter" },
    doctors.map((doctor) =>
      h(
        "a",
        { class: "sv-replied-row", href: routeHref("talk") },
        h("span", { class: "sv-replied-ri" }, icon("stethoscope")),
        h("span", { class: "sv-replied-t" }, tp("talk.replied", { doctor })),
        icon("chevron"),
      ),
    ),
  );
  const slot = ctx.el.querySelector("[data-replies]");
  const greeting = ctx.el.querySelector(":scope > header");
  if (slot) slot.append(line);
  else if (greeting) greeting.after(line);
  else ctx.el.prepend(line);
}
