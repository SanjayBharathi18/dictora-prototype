import { h, icon } from "../../lib/dom.ts";
import { ThreadResponse } from "../../../shared/schemas/patient.ts";
import { routeHref } from "../router.ts";
import { tpOf, unseenReplies } from "./talk-text.ts";
import type { ViewCtx } from "../ctx.ts";

const LINE_ID = "me-replied";

/**
 * "Dr X replied" on home (CH-16.T10, CH-12.R6.4): one line per doctor whose reply she has not opened yet,
 * linking to the talk view, which shows the reply and marks it seen. Nothing when there is none or the thread
 * can't load. home.ts calls this after drawing.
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
  const title = ctx.el.querySelector("h1");
  if (!doctors.length || !title || !ctx.el.querySelector("#me-today") || ctx.el.querySelector(`#${LINE_ID}`))
    return;
  const tp = tpOf(ctx.t);
  title.after(
    h(
      "p",
      { id: LINE_ID, class: "row" },
      doctors.map((doctor) =>
        h(
          "a",
          { class: "chip verified", href: routeHref("talk") },
          icon("stethoscope"),
          tp("talk.replied", { doctor }),
        ),
      ),
    ),
  );
}
