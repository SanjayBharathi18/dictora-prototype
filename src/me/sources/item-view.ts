import { AI_TIMEOUT_MS, ApiErr } from "../../lib/api.ts";
import { h, icon, replace, type IconName } from "../../lib/dom.ts";
import { LABEL_ICON } from "../../lib/label-chip.ts";
import { toast } from "../../lib/toast.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type { ExtractLine } from "../../../shared/schemas/record-extract.ts";
import type { ItemReply, ItemSummary, ItemView, ReadReason } from "../../../shared/schemas/sources.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { routeHref } from "../router.ts";
import { sourceLine } from "../views/record.ts";
import { sourcesT, type TT } from "./strings.ts";

/**
 * One record item, as she opens it from her papers or from My record: its one source label,
 * whether and how it was read, what was read (page by page), the file, and Read with AI, Read aloud (in the top
 * bar) and Hide. Served at `#/upload?item=`.
 */

const itemsPath = (ctx: ViewCtx) => `/me/patients/${encodeURIComponent(ctx.patient.patientId)}/items`;

/** A state's colour, as the `.src` lines draw it. */
const TONE: Record<string, string> = { ai: "ai", warn: "warn", info: "" };

/**
 * The state of an item in her words: read, not read (and why), demo. A demo item's state ("Demo file, already
 * read") is its one demo chip.
 */
function stateText(v: ItemSummary | ItemView, tt: TT): { text: string; tone: string } | null {
  if (v.demo) return { text: tt("item.demo"), tone: "info" };
  if (v.kind !== "upload") return null;
  if (v.extractMode === "live") return { text: tt("item.read"), tone: "ai" };
  if (v.extractMode === "failed") return { text: tt("upload.readFailed"), tone: "warn" };
  return { text: v.canRead ? tt("upload.notReadYet") : tt("upload.notRead"), tone: "warn" };
}

/**
 * The state as a line, when it adds to the source label: "Read by AI" is already in "Read by AI from your
 * upload", so only a state to act on (not read, failed) or a demo shows.
 */
function stateLine(v: ItemSummary | ItemView, tt: TT): HTMLElement | null {
  const state = stateText(v, tt);
  if (!state || state.tone === "ai") return null;
  return h(
    "span",
    { class: `src ${TONE[state.tone] ?? ""}`.trim() },
    icon(state.tone === "warn" ? "info" : "file"),
    h("span", {}, state.text),
  );
}

/** What a failed read means for her. */
export function reasonText(reason: ReadReason | null, tt: TT): string | null {
  switch (reason) {
    case null:
      return null;
    case "nothing_read":
      return tt("upload.nothingRead");
    case "llm_failed":
      return tt("item.failedNote");
  }
}

/** The server's title, its parts joined with commas ("Lab report (photo), not read"). */
const titleOf = (v: ItemSummary | ItemView) => v.title.replaceAll(" · ", ", ");

const hiddenLine = (ctx: ViewCtx) =>
  h("span", { class: "src warn" }, icon("eyeOff"), h("span", {}, ctx.t("me.record.hidden")));

/** A row for the list of her papers, as on My record: what it is, its date, where it came from. */
export function itemRow(ctx: ViewCtx, v: ItemSummary): HTMLElement {
  const tt = sourcesT(ctx.t);
  return h(
    "a",
    { class: "visit-card me-report", href: routeHref("upload", { item: v.id }), "data-id": v.id },
    icon(LABEL_ICON[v.label.key] as IconName),
    h(
      "span",
      { class: "vc" },
      h("b", {}, titleOf(v) || ctx.t("me.record.open")),
      h("span", { class: "me-at" }, v.date ? labelDate(v.date, ctx.lang) : ctx.t("me.record.undated")),
      sourceLine(v.label, true),
      stateLine(v, tt),
      v.hidden ? hiddenLine(ctx) : null,
    ),
  );
}

/** The lines that were read, page by page (a photo is page 1). */
function linesByPage(lines: ExtractLine[], tt: TT, manyPages: boolean): HTMLElement[] {
  const pages = [...new Set(lines.map((l) => l.page))].sort((a, b) => a - b);
  return pages.map((p) =>
    h(
      "div",
      { class: "me-page" },
      manyPages ? h("h3", {}, tt("item.page", { n: p })) : null,
      h(
        "ul",
        { class: "me-items" },
        lines.filter((l) => l.page === p).map((l) => h("li", {}, l.text)),
      ),
    ),
  );
}

const section = (id: string, title: string, ...body: (HTMLElement | null)[]) =>
  h("section", { "aria-labelledby": id }, h("div", { class: "sec-h" }, h("h2", { id }, title)), ...body);

export async function renderItem(ctx: ViewCtx, itemId: string): Promise<void> {
  const tt = sourcesT(ctx.t);
  const base = `${itemsPath(ctx)}/${encodeURIComponent(itemId)}`;
  const v = await ctx.api<ItemView>("GET", `${base}?lang=${encodeURIComponent(ctx.lang)}`);
  const self = ctx.patient.role === "self";
  const status = h("p", { class: "me-note", role: "status" });
  const error = h("p", { class: "me-error", role: "alert" });
  const busy = (words: string) => status.replaceChildren(icon("loader"), " ", words);

  const read = async (btn: HTMLButtonElement) => {
    btn.disabled = true;
    error.textContent = "";
    busy(tt("upload.reading"));
    try {
      const r = await ctx.api<ItemReply>(
        "POST",
        `${base}/read?lang=${encodeURIComponent(ctx.lang)}`,
        {},
        { timeoutMs: AI_TIMEOUT_MS },
      );
      const why = reasonText(r.reason, tt);
      if (why) toast(why, { tone: "warn" });
      await renderItem(ctx, itemId);
    } catch (err) {
      status.textContent = "";
      error.textContent =
        err instanceof ApiErr && err.code === "llm_unavailable"
          ? tt("upload.notRead")
          : errorText(err, ctx.t);
      btn.disabled = false;
    }
  };

  // Read aloud: the title and what was read. It sits in the top bar.
  const aloud = () => [v.title, ...v.lines.map((l) => l.text)].join(". ");
  const readAloud = h(
    "button",
    {
      class: "icon-btn",
      type: "button",
      "data-bar-tool": "",
      "aria-label": tt("item.readAloud"),
      title: tt("item.readAloud"),
      onclick: async () => {
        const r = await ctx.speak(aloud());
        if (r.blocked) status.textContent = ctx.t("me.soundBlocked");
      },
    },
    icon("volume"),
  );

  // The one thing to do here, when there is one: read (again) with AI.
  const readBtn: HTMLButtonElement | null = v.canRead
    ? h(
        "button",
        { class: "btn primary lg block", type: "button", onclick: () => void read(readBtn!) },
        icon(v.extractMode === "failed" ? "reset" : "bolt"),
        v.extractMode === "failed" ? ctx.t("me.retry") : tt("upload.readNow"),
      )
    : null;

  const hidden = h("p", { class: "me-src-line", hidden: v.hidden ? null : true }, hiddenLine(ctx));
  const hideRow = () => {
    const box = h("input", {
      type: "checkbox",
      class: "switch",
      role: "switch",
      id: "me-hide",
      checked: v.hidden ? true : null,
    });
    box.addEventListener("change", () => {
      const on = box.checked;
      box.disabled = true;
      ctx
        .api("PATCH", base, { hidden: on })
        .then(() => {
          v.hidden = on;
          hidden.hidden = !on;
          toast(on ? ctx.t("me.record.hidden") : ctx.t("me.saved"));
        })
        .catch((err: unknown) => {
          box.checked = !on;
          toast(errorText(err, ctx.t), { tone: "danger" });
        })
        .finally(() => (box.disabled = false));
    });
    return h(
      "div",
      { class: "rows me-settings" },
      h(
        "label",
        { class: "rowlink", for: "me-hide" },
        h("span", { class: "ri" }, icon("eyeOff")),
        h("span", { class: "rt" }, ctx.t("me.record.hide")),
        box,
      ),
    );
  };

  const file = v.file;
  const meta = [v.date ? labelDate(v.date, ctx.lang) : null, v.facility, v.author].filter(Boolean);
  const state = stateLine(v, tt);

  replace(
    ctx.el,
    h(
      "header",
      { class: "me-head" },
      h("h1", {}, titleOf(v)),
      readAloud,
      meta.length ? h("p", { class: "me-lead" }, meta.join(", ")) : null,
      h("p", { class: "me-src-line" }, sourceLine(v.label, meta.length > 0)),
      state ? h("p", { class: "me-src-line" }, state) : null,
      hidden,
    ),
    v.demo ? h("p", { class: "me-note" }, tt("item.demoNote")) : null,
    readBtn ? h("div", { class: "me-actions" }, readBtn) : null,
    status,
    error,
    v.lines.length
      ? section("me-item-lines", tt("item.lines"), ...linesByPage(v.lines, tt, (file?.pages ?? 1) > 1))
      : v.kind === "upload" && v.extractMode !== "none"
        ? h("p", { class: "me-note" }, tt("item.noLines"))
        : null,
    v.text && !v.lines.length && v.kind === "guest_note" ? h("p", { class: "card me-text" }, v.text) : null,
    file
      ? section(
          "me-item-file",
          tt("item.file"),
          file.mime.startsWith("image/")
            ? h("img", { class: "me-paper", src: file.url, alt: v.title, loading: "lazy" })
            : h("p", { class: "me-note" }, icon("file"), " ", tt("item.pdf", { n: file.pages ?? "?" })),
          h(
            "a",
            { class: "btn outline lg block", href: file.url, target: "_blank", rel: "noopener" },
            icon("open"),
            tt("item.openFile"),
          ),
        )
      : null,
    self ? hideRow() : h("p", { class: "me-note me-self-only" }, ctx.t("me.record.selfOnly")),
  );
}
