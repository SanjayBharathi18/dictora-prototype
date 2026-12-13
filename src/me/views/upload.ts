import { AI_TIMEOUT_MS, ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { DEMO_PICKER } from "../../../shared/record/demo-files.ts";
import { pdfPageCount } from "../../../shared/record/sources.ts";
import {
  MAX_PDF_PAGES,
  MAX_UPLOAD_BYTES,
  UploadDocType,
  type AbhaLinked,
  type AbhaStatus,
  type ItemList,
  type ItemReply,
} from "../../../shared/schemas/sources.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { itemRow, reasonText, renderItem } from "../sources/item-view.ts";
import { bytesToBase64, downscalePhoto, isPdf } from "../sources/photo.ts";
import { sourcesT, type TT } from "../sources/strings.ts";

/** An upload can take a while on a phone's network: up to 6 MB. */
const UPLOAD_TIMEOUT_MS = 90_000;

/** Her words for a failed upload. */
function uploadError(err: unknown, ctx: ViewCtx, tt: TT): string {
  if (err instanceof ApiErr)
    switch (err.code) {
      case "unsupported_file":
        return tt("upload.notSupported");
      case "file_too_large":
      case "payload_too_large":
        return tt("upload.tooBig");
      case "too_many_pages":
        return tt("upload.tooManyPages");
      case "too_many_uploads":
        return tt("upload.tooMany");
    }
  return errorText(err, ctx.t);
}

/** A fold for what few people need (demo files, ABHA): closed until she opens it. */
const fold = (ic: "file" | "shield", title: string, ...body: (HTMLElement | null)[]) =>
  h(
    "details",
    { class: "me-fold" },
    h("summary", {}, icon(ic), h("span", {}, title), icon("expand")),
    h("div", { class: "me-fold-body" }, ...body),
  );

/**
 * `#/upload`: she (or her family) adds a photo or PDF of a paper from any hospital: what it
 * is, its date, then Take a photo (the one main step) or choose a file. It is stored at once, then read by AI
 * when the server has a key ("Not read: AI reading is not switched on here" when not). Demo mode adds demo files
 * and ABHA (demo), each folded away; her papers are listed last. `#/upload?item=` opens one item.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const item = ctx.params["item"];
  if (item) return renderItem(ctx, item);
  const tt = sourcesT(ctx.t);
  const pid = encodeURIComponent(ctx.patient.patientId);
  const lang = encodeURIComponent(ctx.lang);
  const [list, abha] = await Promise.all([
    ctx.api<ItemList>("GET", `/me/patients/${pid}/items?lang=${lang}`),
    ctx.api<AbhaStatus>("GET", `/me/patients/${pid}/abha`),
  ]);
  const papers = list.items.filter((x) => x.kind === "upload" || x.kind === "abha");

  // ---- Upload: what it is, its date, then a photo or a file.
  const docType = h(
    "select",
    { id: "me-doc-type", name: "docType", class: "me-select" },
    UploadDocType.options.map((k) => h("option", { value: k }, tt(`doc.${k}`))),
  );
  const date = h("input", {
    id: "me-doc-date",
    name: "date",
    type: "date",
    max: new Date().toISOString().slice(0, 10),
  });
  const status = h("p", { class: "me-note", role: "status", "aria-live": "polite" });
  const error = h("p", { class: "me-error", role: "alert" });
  const camera = h("input", { type: "file", accept: "image/*", capture: "environment", hidden: true });
  const chooser = h("input", { type: "file", accept: "image/*,application/pdf", hidden: true });
  const takeBtn = h(
    "button",
    { class: "btn primary lg block", type: "button", onclick: () => camera.click() },
    icon("camera"),
    tt("upload.takePhoto"),
  );
  const chooseBtn = h(
    "button",
    { class: "btn outline lg block", type: "button", onclick: () => chooser.click() },
    icon("file"),
    tt("upload.choose"),
  );
  const busy = (on: boolean) => {
    takeBtn.disabled = on;
    chooseBtn.disabled = on;
  };
  const say = (text: string) => status.replaceChildren(icon("loader"), " ", text);

  const send = async (file: File) => {
    error.textContent = "";
    busy(true);
    try {
      say(tt("upload.preparing"));
      let mime: "image/jpeg" | "application/pdf";
      let bytes: Uint8Array;
      if (isPdf(file)) {
        if (file.size > MAX_UPLOAD_BYTES) throw new Error(tt("upload.tooBig"));
        bytes = new Uint8Array(await file.arrayBuffer());
        const pages = pdfPageCount(bytes);
        if (pages !== null && pages > MAX_PDF_PAGES) throw new Error(tt("upload.tooManyPages"));
        mime = "application/pdf";
      } else {
        let jpeg: Blob;
        try {
          jpeg = await downscalePhoto(file);
        } catch {
          throw new Error(tt("upload.notSupported"));
        }
        bytes = new Uint8Array(await jpeg.arrayBuffer());
        mime = "image/jpeg";
      }
      say(tt("upload.uploading"));
      let { item: added } = await ctx.api<ItemReply>(
        "POST",
        `/me/patients/${pid}/uploads?lang=${lang}`,
        {
          docType: docType.value,
          mime,
          data: bytesToBase64(bytes),
          date: date.value || null,
        },
        { timeoutMs: UPLOAD_TIMEOUT_MS },
      );
      let note = list.canRead ? null : tt("upload.notRead");
      if (added.canRead) {
        say(tt("upload.reading"));
        try {
          const r = await ctx.api<ItemReply>(
            "POST",
            `/me/patients/${pid}/items/${encodeURIComponent(added.id)}/read?lang=${lang}`,
            {},
            { timeoutMs: AI_TIMEOUT_MS },
          );
          added = r.item;
          note = reasonText(r.reason, tt);
        } catch (err) {
          // Stored all the same: the item says it was not read, and offers to try again.
          note = errorText(err, ctx.t);
        }
      }
      status.textContent = "";
      const said = [tt("upload.saved"), note].filter(Boolean).join(" ");
      toast(said, { tone: note ? "warn" : "info" });
      void ctx.speak(said);
      ctx.go("upload", { item: added.id });
    } catch (err) {
      status.textContent = "";
      error.textContent =
        err instanceof Error && !(err instanceof ApiErr) ? err.message : uploadError(err, ctx, tt);
    } finally {
      busy(false);
    }
  };
  for (const input of [camera, chooser])
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      input.value = "";
      if (file) void send(file);
    });

  // ---- Try a demo file (demo mode): a fictional paper, already read.
  const demoFold = ctx.cfg.demo
    ? fold(
        "file",
        tt("demo.title"),
        h("p", { class: "me-note" }, tt("demo.intro")),
        h(
          "div",
          { class: "rows" },
          DEMO_PICKER.map((k) =>
            h(
              "button",
              {
                class: "rowlink",
                type: "button",
                onclick: async (e: Event) => {
                  const btn = e.currentTarget as HTMLButtonElement;
                  btn.disabled = true;
                  try {
                    const r = await ctx.api<ItemReply & { existing: boolean }>(
                      "POST",
                      `/me/patients/${pid}/demo-files?lang=${lang}`,
                      { key: k },
                    );
                    toast(r.existing ? tt("demo.have") : tt("demo.added"));
                    ctx.go("upload", { item: r.item.id });
                  } catch (err) {
                    toast(errorText(err, ctx.t), { tone: "danger" });
                    btn.disabled = false;
                  }
                },
              },
              h("span", { class: "ri" }, icon("file")),
              h("span", { class: "rt" }, tt(`demo.${k}`)),
              icon("plus"),
            ),
          ),
        ),
      )
    : null;

  // ---- ABHA (demo): never a real ABDM connection, and it says so.
  const abhaInput = h("input", {
    id: "me-abha",
    name: "abha",
    inputmode: "numeric",
    autocomplete: "off",
    maxlength: 20,
    placeholder: "91-1234-5678-9012",
    "aria-describedby": "me-abha-error",
  });
  const abhaError = h("p", { class: "me-error", id: "me-abha-error", role: "alert" });
  const abhaBtn = h(
    "button",
    { class: "btn primary lg block", type: "submit" },
    icon("shield"),
    tt("abha.link"),
  );
  const abhaForm = h(
    "form",
    { class: "me-form", novalidate: true },
    h(
      "div",
      { class: "field" },
      h("label", { for: "me-abha" }, tt("abha.number")),
      h("div", { class: "box" }, abhaInput),
      abhaError,
    ),
    abhaBtn,
  );
  abhaForm.addEventListener("submit", (e) => {
    e.preventDefault();
    abhaError.textContent = "";
    abhaBtn.disabled = true;
    void (async () => {
      try {
        const r = await ctx.api<AbhaLinked>("POST", `/me/patients/${pid}/abha?lang=${lang}`, {
          abhaNumber: abhaInput.value,
        });
        const said = r.imported ? tt("abha.imported", { n: r.imported }) : tt("abha.nothingNew");
        toast(said);
        void ctx.speak(said);
        await render(ctx);
      } catch (err) {
        abhaError.textContent =
          err instanceof ApiErr && (err.code === "invalid_abha" || err.code === "invalid_body")
            ? tt("abha.bad")
            : err instanceof ApiErr && err.code === "abha_unavailable"
              ? tt("abha.off")
              : errorText(err, ctx.t);
        abhaBtn.disabled = false;
      }
    })();
  });
  // Folded away, and only where linking works or a link exists (there is nothing to do otherwise).
  const abhaFold = !(abha.available || abha.linked)
    ? null
    : fold(
        "shield",
        tt("abha.title"),
        h("p", { class: "me-note" }, tt("abha.intro")),
        abha.linked
          ? h(
              "p",
              { class: "me-src-line" },
              h(
                "span",
                { class: "src" },
                icon("check"),
                h("span", {}, tt("abha.linked", { masked: abha.abhaMasked ?? "" })),
              ),
            )
          : abhaForm,
      );

  replace(
    ctx.el,
    h("h1", {}, ctx.t("me.tile.upload")),
    h("p", { class: "me-lead" }, tt("upload.intro")),
    h(
      "div",
      { class: "me-form me-upload" },
      h("label", { class: "field", for: "me-doc-type" }, tt("upload.docType"), docType),
      h("label", { class: "field", for: "me-doc-date" }, tt("upload.date"), date),
    ),
    h("div", { class: "me-actions" }, takeBtn, chooseBtn),
    camera,
    chooser,
    status,
    error,
    list.canRead
      ? h("p", { class: "me-note me-upload-note" }, icon("info"), h("span", {}, tt("upload.willRead")))
      : h(
          "p",
          { class: "me-src-line" },
          h("span", { class: "src warn" }, icon("info"), h("span", {}, tt("upload.notRead"))),
        ),
    h("p", { class: "me-note me-upload-note" }, icon("lock"), h("span", {}, tt("upload.privacy"))),
    demoFold,
    abhaFold,
    h(
      "section",
      { "aria-labelledby": "me-papers-h" },
      h("div", { class: "sec-h" }, h("h2", { id: "me-papers-h" }, tt("upload.yours"))),
      papers.length
        ? h(
            "div",
            { class: "card me-group" },
            papers.map((x) => itemRow(ctx, x)),
          )
        : h("p", { class: "me-note" }, tt("upload.none")),
    ),
  );
}
