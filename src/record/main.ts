import "../styles/boards.css";
import { initShell } from "../lib/shell.ts";
import { api } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { $, h, param, replace } from "../lib/dom.ts";
import { renderSimilar } from "./panel-similar.ts";
import { renderCover } from "./panel-cover.ts";
import type { PanelCtx } from "./panel-ctx.ts";

// The doctor's view of a record a patient shares (CH-10 builds it; a stub page until then).
await boot(() => initShell("record"));
const similar = h("div");
const cover = h("div");
replace(
  $("#main"),
  h("h1", {}, "Shared record"),
  h(
    "p",
    { class: "muted" },
    "Coming soon: the record a patient shares with you by QR or code, with her visits from every hospital and their sources, a brief for this visit, open loops and questions to her record.",
  ),
  h("div", { class: "columns" }, similar, cover),
);
const ctx: PanelCtx = { api, accessId: param("access") ?? "", patientId: "", procedure: null, lang: "en-IN" };
await Promise.all([renderSimilar(similar, ctx), renderCover(cover, ctx)]);
