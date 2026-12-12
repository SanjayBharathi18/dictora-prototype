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

/**
 * `#/upload` (CH-11.R1, R2, R3): she (or her family) adds a photo or PDF of a paper from any hospital. It
 * is stored at once, then read by AI when the server has a key ("Not read: AI reading is not switched on here" when
 * not). Demo mode adds "Try a demo file" and ABHA (demo). `#/upload?item=` opens one item.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const item = ctx.params["item"];
  if (item) return renderItem(ctx, item, "upload");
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
    { name: "docType" },
    UploadDocType.options.map((k) => h("option", { value: k }, tt(`doc.${k}`))),
  );
  const date = h("input", { name: "date", type: "date", max: new Date().toISOString().slice(0, 10) });
  const status = h("p", { class: "muted", role: "status", "aria-live": "polite" });
  const error = h("p", { class: "error-text", role: "alert" });
  const camera = h("input", { type: "file", accept: "image/*", capture: "environment", hidden: true });
  const chooser = h("input", { type: "file", accept: "image/*,application/pdf", hidden: true });
  const takeBtn = h(
    "button",
    { class: "btn primary xl", type: "button", onclick: () => camera.click() },
    icon("upload"),
    tt("upload.takePhoto"),
  );
  const chooseBtn = h(
    "button",
    { class: "btn lg", type: "button", onclick: () => chooser.click() },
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

  const uploadCard = h(
    "section",
    { class: "card stack" },
    h("label", { class: "field" }, tt("upload.docType"), docType),
    h("label", { class: "field" }, tt("upload.date"), date),
    h("div", { class: "row" }, takeBtn, chooseBtn),
    camera,
    chooser,
    list.canRead
      ? h("p", { class: "small muted" }, tt("upload.willRead"))
      : h("p", {}, h("span", { class: "chip warn" }, icon("info"), tt("upload.notRead"))),
    h("p", { class: "small muted" }, tt("upload.privacy")),
    status,
    error,
  );

  // ---- Try a demo file (demo mode): a fictional paper, already read.
  const demoCard = ctx.cfg.demo
    ? h(
        "section",
        { class: "card stack" },
        h("h2", {}, tt("demo.title")),
        h("p", { class: "small muted" }, tt("demo.intro")),
        h(
          "div",
          { class: "row" },
          DEMO_PICKER.map((k) =>
            h(
              "button",
              {
                class: "btn lg",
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
              icon("file"),
              tt(`demo.${k}`),
            ),
          ),
        ),
      )
    : null;

  // ---- ABHA (demo): never a real ABDM connection, and it says so.
  const abhaInput = h("input", {
    name: "abha",
    inputmode: "numeric",
    autocomplete: "off",
    maxlength: 20,
    placeholder: "91-1234-5678-9012",
  });
  const abhaError = h("p", { class: "error-text", role: "alert" });
  const abhaBtn = h("button", { class: "btn primary lg", type: "submit" }, icon("shield"), tt("abha.link"));
  const abhaForm = h(
    "form",
    { class: "stack", novalidate: true },
    h("label", { class: "field" }, tt("abha.number"), abhaInput),
    abhaError,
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
  const abhaCard = h(
    "section",
    { class: "card stack" },
    h("h2", {}, icon("shield"), " ", tt("abha.title")),
    h("p", { class: "small muted" }, tt("abha.intro")),
    abha.linked
      ? h("p", {}, h("span", { class: "chip info" }, tt("abha.linked", { masked: abha.abhaMasked ?? "" })))
      : abha.available
        ? abhaForm
        : h("p", { class: "muted" }, tt("abha.off")),
  );

  replace(
    ctx.el,
    h("h1", {}, icon("upload"), " ", ctx.t("me.tile.upload")),
    h("p", { class: "muted" }, tt("upload.intro")),
    uploadCard,
    demoCard,
    abhaCard,
    h(
      "section",
      { class: "card stack" },
      h("h2", {}, tt("upload.yours")),
      papers.length
        ? h(
            "ul",
            { class: "me-lines" },
            papers.map((x) => itemRow(ctx, x, "upload")),
          )
        : h("p", { class: "muted" }, tt("upload.none")),
    ),
  );
}
