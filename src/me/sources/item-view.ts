import { AI_TIMEOUT_MS, ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type { ExtractLine } from "../../../shared/schemas/record-extract.ts";
import type {
  ItemReply,
  ItemSummary,
  ItemView,
  ReadReason,
  RecordingFinished,
} from "../../../shared/schemas/sources.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { LABEL_CHIP } from "../views/record.ts";
import { sourcesT, type TT } from "./strings.ts";

/**
 * One record item, as she opens it from her uploads or recordings (CH-11.R5.2): its one source label
 * (C19), whether and how it was read, what was read (page by page) or said, the file, and Read with AI,
 * Read aloud and Hide. Served at `#/upload?item=` and `#/record-visit?item=`.
 */

const itemsPath = (ctx: ViewCtx) => `/me/patients/${encodeURIComponent(ctx.patient.patientId)}/items`;

/** How the words of a recording were heard: the same badges as the rest of the app. */
export function sttBadge(stt: string, ctx: ViewCtx, tt: TT): string {
  if (stt === "cloud") return ctx.t("me.badge.cloudSpeech");
  if (stt === "browser") return ctx.t("me.badge.browserMic");
  return tt("record.typed");
}

/** The state of an item in her words: read, not read (and why), demo, a recording's summary. */
export function stateText(v: ItemSummary | ItemView, tt: TT): { text: string; tone: string } | null {
  if (v.demo) return { text: tt("item.demo"), tone: "info" };
  if (v.kind === "recording") {
    if (v.recording?.status === "recording") return { text: tt("record.inProgress"), tone: "warn" };
    if (v.extractMode === "live") return { text: tt("item.summarised"), tone: "ai" };
    if (v.extractMode === "failed") return { text: tt("record.summaryFailed"), tone: "warn" };
    return { text: v.canRead ? tt("record.notSummarisedYet") : tt("record.notSummarised"), tone: "warn" };
  }
  if (v.kind !== "upload") return null;
  if (v.extractMode === "live") return { text: tt("item.read"), tone: "ai" };
  if (v.extractMode === "failed") return { text: tt("upload.readFailed"), tone: "warn" };
  return { text: v.canRead ? tt("upload.notReadYet") : tt("upload.notRead"), tone: "warn" };
}

/** What a failed read or summary means for her. */
export function reasonText(reason: ReadReason | null, tt: TT): string | null {
  switch (reason) {
    case null:
      return null;
    case "nothing_read":
      return tt("upload.nothingRead");
    case "nothing_said":
    case "nothing_grounded":
      return tt("record.nothingToSummarise");
    case "busy":
      return tt("item.busy");
    case "llm_failed":
      return tt("item.failedNote");
  }
}

/** A short line for a list: date, label and state. */
export function itemRow(ctx: ViewCtx, v: ItemSummary, view: string): HTMLElement {
  const tt = sourcesT(ctx.t);
  const state = stateText(v, tt);
  return h(
    "li",
    { class: "stack", "data-id": v.id },
    h(
      "div",
      { class: "row between" },
      h("strong", {}, v.title),
      h("span", { class: "small muted" }, v.date ? labelDate(v.date, ctx.lang) : "—"),
    ),
    h(
      "div",
      { class: "chips" },
      h("span", { class: `chip ${LABEL_CHIP[v.label.key]}` }, icon("shield"), v.label.text),
      state ? h("span", { class: `chip ${state.tone}` }, state.text) : null,
      v.demo ? h("span", { class: "chip" }, ctx.t("me.record.demo")) : null,
      v.hidden ? h("span", { class: "chip warn" }, ctx.t("me.record.hidden")) : null,
    ),
    h(
      "div",
      { class: "row" },
      h(
        "button",
        { class: "btn primary lg", type: "button", onclick: () => ctx.go(view, { item: v.id }) },
        icon("file"),
        ctx.t("me.record.open"),
      ),
    ),
  );
}

/** The lines that were read, page by page (a photo is page 1). */
function linesByPage(lines: ExtractLine[], tt: TT, manyPages: boolean): HTMLElement[] {
  const pages = [...new Set(lines.map((l) => l.page))].sort((a, b) => a - b);
  return pages.map((p) =>
    h(
      "div",
      { class: "stack" },
      manyPages ? h("h3", {}, tt("item.page", { n: p })) : null,
      h(
        "ul",
        { class: "me-lines" },
        lines.filter((l) => l.page === p).map((l) => h("li", {}, l.text)),
      ),
    ),
  );
}

export async function renderItem(ctx: ViewCtx, itemId: string, back: string): Promise<void> {
  const tt = sourcesT(ctx.t);
  const base = `${itemsPath(ctx)}/${encodeURIComponent(itemId)}`;
  const v = await ctx.api<ItemView>("GET", `${base}?lang=${encodeURIComponent(ctx.lang)}`);
  const self = ctx.patient.role === "self";
  const recording = v.kind === "recording";
  const status = h("p", { class: "muted", role: "status" });
  const error = h("p", { class: "error-text", role: "alert" });
  const state = stateText(v, tt);

  const read = async (btn: HTMLButtonElement) => {
    btn.disabled = true;
    error.textContent = "";
    status.replaceChildren(icon("loader"), " ", recording ? tt("record.summarising") : tt("upload.reading"));
    try {
      const r = await ctx.api<ItemReply>(
        "POST",
        `${base}/read?lang=${encodeURIComponent(ctx.lang)}`,
        {},
        { timeoutMs: AI_TIMEOUT_MS },
      );
      const why = reasonText(r.reason, tt);
      if (why) toast(why, { tone: "warn" });
      await renderItem(ctx, itemId, back);
    } catch (err) {
      status.textContent = "";
      error.textContent =
        err instanceof ApiErr && err.code === "llm_unavailable"
          ? tt("upload.notRead")
          : errorText(err, ctx.t);
      btn.disabled = false;
    }
  };

  // A recording left open (a closed tab, a dead phone): she stops it here, and it is saved.
  const stopOpen = async (btn: HTMLButtonElement) => {
    btn.disabled = true;
    error.textContent = "";
    status.replaceChildren(icon("loader"), " ", tt("record.saving"));
    try {
      const pid = encodeURIComponent(ctx.patient.patientId);
      const r = await ctx.api<RecordingFinished>(
        "POST",
        `/me/patients/${pid}/recordings/${encodeURIComponent(itemId)}/finish?lang=${encodeURIComponent(ctx.lang)}`,
        { durationSec: null },
        { timeoutMs: AI_TIMEOUT_MS },
      );
      if (r.discarded) {
        toast(tt("record.discarded"));
        ctx.go(back);
        return;
      }
      const why = reasonText(r.reason, tt);
      if (why) toast(why, { tone: "warn" });
      await renderItem(ctx, itemId, back);
    } catch (err) {
      status.textContent = "";
      error.textContent = errorText(err, ctx.t);
      btn.disabled = false;
    }
  };

  const hide = async () => {
    await ctx.api("PATCH", base, { hidden: !v.hidden });
    toast(ctx.t("me.saved"));
    await renderItem(ctx, itemId, back);
  };

  // Read aloud: the title and what was read, or the summary, else what was said.
  const aloud = () => {
    const words = v.lines.length ? v.lines.map((l) => l.text) : v.transcript.map((x) => x.text);
    return [v.title, ...words].join(". ");
  };
  const readAloud = h(
    "button",
    {
      class: "btn lg",
      type: "button",
      onclick: async () => {
        const r = await ctx.speak(aloud());
        if (r.blocked) status.textContent = ctx.t("me.soundBlocked");
      },
    },
    icon("volume"),
    tt("item.readAloud"),
  );

  const readBtn: HTMLButtonElement | null = v.canRead
    ? h(
        "button",
        { class: "btn primary lg", type: "button", onclick: () => void read(readBtn!) },
        icon("reset"),
        v.extractMode === "failed"
          ? ctx.t("me.retry")
          : recording
            ? tt("record.summarise")
            : tt("upload.readNow"),
      )
    : null;

  const file = v.file;
  const fileCard = file
    ? h(
        "section",
        { class: "card stack" },
        h("h2", {}, icon("file"), " ", tt("item.file")),
        file.mime.startsWith("image/")
          ? h("img", { src: file.url, alt: v.title, loading: "lazy", style: "max-width: 100%; height: auto" })
          : h("p", { class: "muted" }, tt("item.pdf", { n: file.pages ?? "?" })),
        h(
          "a",
          { class: "btn lg", href: file.url, target: "_blank", rel: "noopener" },
          icon("file"),
          tt("item.openFile"),
        ),
      )
    : null;

  const rec = v.recording;
  const stopBtn: HTMLButtonElement | null =
    rec?.status === "recording"
      ? h(
          "button",
          { class: "btn primary lg", type: "button", onclick: () => void stopOpen(stopBtn!) },
          icon("stop"),
          tt("record.stop"),
        )
      : null;
  replace(
    ctx.el,
    h("h1", {}, v.title),
    h(
      "p",
      { class: "muted" },
      [v.date ? labelDate(v.date, ctx.lang) : null, v.facility, v.author].filter(Boolean).join(" · "),
    ),
    h(
      "div",
      { class: "chips" },
      h("span", { class: `chip ${LABEL_CHIP[v.label.key]}` }, icon("shield"), v.label.text),
      state ? h("span", { class: `chip ${state.tone}` }, state.text) : null,
      v.demo ? h("span", { class: "chip" }, ctx.t("me.record.demo")) : null,
      v.hidden ? h("span", { class: "chip warn" }, ctx.t("me.record.hidden")) : null,
      ...(rec
        ? rec.stt.map((s) => h("span", { class: "chip info" }, icon("mic"), sttBadge(s, ctx, tt)))
        : []),
    ),
    v.demo ? h("p", { class: "small muted" }, tt("item.demoNote")) : null,
    status,
    error,
    v.lines.length
      ? h(
          "section",
          { class: "card stack" },
          h("h2", {}, icon("clipboard"), " ", recording ? tt("item.summary") : tt("item.lines")),
          recording ? h("p", { class: "small muted" }, v.label.text) : null,
          ...linesByPage(v.lines, tt, !recording && (file?.pages ?? 1) > 1),
        )
      : !recording && v.kind === "upload" && v.extractMode !== "none"
        ? h("p", { class: "card empty" }, tt("item.noLines"))
        : null,
    recording
      ? h(
          "section",
          { class: "card stack me-transcript" },
          h("h2", {}, icon("message"), " ", tt("item.words")),
          rec
            ? h(
                "p",
                { class: "small muted" },
                rec.durationSec === null
                  ? tt("record.lineCount", { n: rec.lineCount })
                  : tt("record.facts", {
                      n: rec.lineCount,
                      min: Math.max(1, Math.round(rec.durationSec / 60)),
                    }),
              )
            : null,
          v.transcript.length
            ? h(
                "ul",
                { class: "me-lines" },
                v.transcript.map((x) =>
                  h(
                    "li",
                    {},
                    h("span", { class: "orig" }, x.text),
                    x.english ? h("div", { class: "small muted", lang: "en" }, x.english) : null,
                  ),
                ),
              )
            : h("p", { class: "muted" }, tt("record.noWords")),
        )
      : null,
    v.text && !v.lines.length && v.kind === "guest_note" ? h("p", { class: "card" }, v.text) : null,
    fileCard,
    h(
      "div",
      { class: "row" },
      stopBtn,
      readBtn,
      readAloud,
      self
        ? h(
            "button",
            { class: "btn lg", type: "button", "aria-pressed": String(v.hidden), onclick: () => void hide() },
            icon(v.hidden ? "undo" : "x"),
            v.hidden ? ctx.t("me.record.show") : ctx.t("me.record.hide"),
          )
        : h("p", { class: "small muted" }, ctx.t("me.record.selfOnly")),
    ),
    h(
      "button",
      { class: "btn ghost", type: "button", onclick: () => ctx.go(back) },
      icon("left"),
      ctx.t("me.back"),
    ),
  );
}
