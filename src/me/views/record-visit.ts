import { AI_TIMEOUT_MS, ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { earcon } from "../../voice/earcons.ts";
import { speechRecognitionAvailable } from "../../voice/webspeech.ts";
import { LANGUAGES, nativeName } from "../../../shared/i18n/languages.ts";
import { LangCode } from "../../../shared/schemas/api.ts";
import type {
  ItemList,
  ItemReply,
  LinesReply,
  RecordingFinished,
  SttKind,
} from "../../../shared/schemas/sources.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { itemRow, reasonText, renderItem, sttBadge } from "../sources/item-view.ts";
import {
  createLineQueue,
  createVisitRecorder,
  micTrouble,
  TROUBLE_KEY,
  type Ear,
  type QueuedLine,
} from "../sources/recorder.ts";
import { sourcesT, type TT } from "../sources/strings.ts";

/** At most this long to send the last words when she stops (a slow network); then it is saved anyway. */
const FLUSH_MS = 20_000;

/** A recording still open when the view is left or drawn again: it is stopped and saved first. */
let open: { leave: () => void } | null = null;

const earText = (ear: Ear, ctx: ViewCtx, tt: TT) =>
  ear === "none" ? tt("record.typeOnly") : sttBadge(ear, ctx, tt);

/**
 * `#/record-visit` (CH-11.R4): she records her own visit to a doctor who doesn't use Dictora. First the
 * doctor's yes (her tap), then her own yes, said or tapped (C4). Her words are heard by cloud speech or
 * the browser (or typed) and saved as she goes; audio is never stored. With a key the words are
 * summarised, each line checked against them; with zero keys the words are kept, "Browser mic".
 * `#/record-visit?item=` opens one recording.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  open?.leave();
  const item = ctx.params["item"];
  if (item) return renderItem(ctx, item, "record-visit");
  const tt = sourcesT(ctx.t);
  const pid = encodeURIComponent(ctx.patient.patientId);
  const lang = encodeURIComponent(ctx.lang);
  const list = await ctx.api<ItemList>("GET", `/me/patients/${pid}/items?lang=${lang}`);
  const recordings = list.items.filter((x) => x.kind === "recording");

  const doctor = h("input", { name: "doctor", maxlength: 80, autocomplete: "off" });
  const place = h("input", { name: "place", maxlength: 120, autocomplete: "off" });
  const language = h(
    "select",
    { name: "language" },
    LANGUAGES.map((l) =>
      h("option", { value: l.code, selected: l.code === ctx.patient.language }, `${l.native} · ${l.name}`),
    ),
  );
  const status = h("p", { class: "muted", role: "status", "aria-live": "polite" });
  const error = h("p", { class: "error-text", role: "alert" });
  const doctorYes = h(
    "button",
    { class: "btn primary xl", type: "button" },
    icon("check"),
    tt("record.doctorYes"),
  );

  const begin = async () => {
    error.textContent = "";
    doctorYes.disabled = true;
    try {
      // The doctor's yes was her tap; now her own yes, by voice or tap (C4).
      const yes = await ctx.askYesNo(tt("record.askHer"), { title: tt("record.consentTitle") });
      if (yes.answer !== "yes") {
        status.textContent = tt("record.noConsent");
        return;
      }
      const lng = LangCode.safeParse(language.value);
      const speechLang = lng.success ? lng.data : ctx.patient.language;
      const stt: SttKind =
        ctx.cfg.sttProvider === "cloud" ? "cloud" : speechRecognitionAvailable() ? "browser" : "typed";
      const started = await ctx.api<ItemReply>("POST", `/me/patients/${pid}/recordings?lang=${lang}`, {
        consent: {
          doctorAgreed: true,
          given: true,
          method: yes.method,
          transcript: yes.heard,
          language: ctx.lang,
        },
        language: speechLang,
        stt,
        doctor: doctor.value.trim() || null,
        place: place.value.trim() || null,
      });
      await record(ctx, tt, started.item.id, speechLang, list.canRead);
    } catch (err) {
      error.textContent = errorText(err, ctx.t);
    } finally {
      doctorYes.disabled = false;
    }
  };
  doctorYes.addEventListener("click", () => void begin());

  replace(
    ctx.el,
    h("h1", {}, icon("mic"), " ", ctx.t("me.tile.recordVisit")),
    h("p", { class: "muted" }, tt("record.intro")),
    h(
      "section",
      { class: "card stack" },
      h("label", { class: "field" }, tt("record.doctorName"), doctor),
      h("label", { class: "field" }, tt("record.place"), place),
      h("label", { class: "field" }, tt("record.language"), language),
      h("p", { class: "me-what" }, tt("record.askDoctor")),
      doctorYes,
      ctx.lang !== ctx.patient.language
        ? h("p", { class: "small muted" }, tt("record.askedIn", { language: nativeName(ctx.lang) }))
        : null,
      h("p", { class: "small muted" }, icon("shield"), " ", tt("record.audioNever")),
      list.canRead
        ? h("p", { class: "small muted" }, tt("record.willSummarise"))
        : h("p", {}, h("span", { class: "chip warn" }, icon("info"), tt("record.noSummaryNoKey"))),
      status,
      error,
    ),
    h(
      "section",
      { class: "card stack" },
      h("h2", {}, tt("record.yours")),
      recordings.length
        ? h(
            "ul",
            { class: "me-lines" },
            recordings.map((x) => itemRow(ctx, x, "record-visit")),
          )
        : h("p", { class: "muted" }, tt("record.none")),
    ),
  );
}

/** The recording itself: the microphone, her words as they come, typing, and Stop. */
async function record(ctx: ViewCtx, tt: TT, itemId: string, speechLang: LangCode, canRead: boolean) {
  const pid = encodeURIComponent(ctx.patient.patientId);
  const lang = encodeURIComponent(ctx.lang);
  const base = `/me/patients/${pid}/recordings/${encodeURIComponent(itemId)}`;
  const startedAt = Date.now();

  const words = h("ul", { class: "me-lines me-transcript", "aria-live": "polite" });
  const interim = h("p", { class: "muted" });
  const saving = h("p", { class: "small muted", role: "status" });
  const hearing = h("p", { class: "small muted" });
  const trouble = h("p", { class: "error-text", role: "alert" });
  const earChip = h("span", { class: "chip info" });
  const level = h("span", {});
  const mic = h(
    "div",
    { class: "mic", "data-state": "listening", role: "img", "aria-label": tt("record.listening") },
    icon("mic"),
  );

  const queue = createLineQueue({
    send: (seq, stt, lines) =>
      ctx.api<LinesReply>("POST", `${base}/lines`, { seq, stt, lines }, { timeoutMs: 15_000 }),
    onState: (s) => {
      saving.textContent = s.closed
        ? queue.error instanceof ApiErr && queue.error.code === "recording_too_long"
          ? tt("record.tooLong")
          : tt("record.closed")
        : s.failing
          ? tt("record.retrying", { n: s.pending })
          : s.pending
            ? tt("record.savingWords")
            : tt("record.savedCount", { n: s.sent });
    },
  });

  const show = (line: QueuedLine) => {
    words.append(
      h(
        "li",
        {},
        h("span", { class: "orig", lang: speechLang.slice(0, 2) }, line.text),
        line.english ? h("div", { class: "small muted", lang: "en" }, line.english) : null,
      ),
    );
  };
  const heard = (line: QueuedLine, stt: SttKind) => {
    show(line);
    queue.push(line, stt);
  };

  const rec = createVisitRecorder({
    lang: speechLang,
    cloud: ctx.cfg.sttProvider === "cloud",
    onLine: heard,
    onInterim: (t) => (interim.textContent = t),
    onLevel: (v) => (level.style.width = `${Math.round(v * 100)}%`),
    onEar: (ear) => {
      earChip.replaceChildren(icon(ear === "none" ? "keyboard" : "mic"), earText(ear, ctx, tt));
      mic.setAttribute("data-state", ear === "none" ? "blocked" : "listening");
    },
    onTrouble: (t) => {
      trouble.textContent = tt(TROUBLE_KEY[t]);
      if (t === "switched") toast(tt(TROUBLE_KEY[t]), { tone: "warn" });
    },
    onBusy: (n) => (hearing.textContent = n ? tt("record.hearing") : ""),
  });

  // Typing: the way without a microphone, and for a word the microphone missed (C10).
  const typed = h("input", { name: "line", maxlength: 2000, autocomplete: "off" });
  const typeForm = h(
    "form",
    { class: "row" },
    h("label", { class: "field" }, tt("record.typeLine"), typed),
    h("button", { class: "btn lg", type: "submit" }, icon("plus"), tt("record.add")),
  );
  typeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!typed.value.trim()) return;
    heard({ text: typed.value, english: null }, "typed");
    typed.value = "";
  });

  let stopping = false;
  const stopBtn = h("button", { class: "btn primary xl", type: "button" }, icon("stop"), tt("record.stop"));

  /** Stops the mic, sends the last words, ends the recording. `quiet`: she left the page. */
  const finish = async (quiet: boolean) => {
    if (stopping) return;
    stopping = true;
    open = null;
    window.removeEventListener("hashchange", onLeave);
    window.removeEventListener("pagehide", onHide);
    stopBtn.disabled = true;
    saving.replaceChildren(icon("loader"), " ", tt("record.saving"));
    await rec.stop();
    earcon.stop();
    await Promise.race([queue.flush(), new Promise((r) => setTimeout(r, FLUSH_MS))]);
    if (queue.state.pending && !quiet) toast(tt("record.notAllSaved"), { tone: "warn" });
    if (canRead && !quiet) saving.replaceChildren(icon("loader"), " ", tt("record.summarising"));
    const durationSec = Math.min(6 * 3600, Math.round((Date.now() - startedAt) / 1000));
    try {
      const r = await ctx.api<RecordingFinished>(
        "POST",
        `${base}/finish?lang=${lang}`,
        { durationSec },
        { timeoutMs: AI_TIMEOUT_MS },
      );
      if (quiet) return;
      if (r.discarded || !r.item) {
        toast(tt("record.discarded"));
        await render(ctx);
        return;
      }
      const note =
        reasonText(r.reason, tt) ?? (r.item.extractMode === "none" ? tt("record.notSummarised") : null);
      const said = [tt("record.saved"), note].filter(Boolean).join(" ");
      toast(said, { tone: note ? "warn" : "info" });
      // The microphone is closed: now it may speak (code rule 7).
      void ctx.speak(said);
      ctx.go("record-visit", { item: itemId });
    } catch (err) {
      if (quiet) return;
      saving.textContent = "";
      trouble.textContent =
        err instanceof ApiErr && err.status === 0 ? tt("record.finishLater") : errorText(err, ctx.t);
      // Still open on the server: Stop again, or leaving the page, tries once more.
      stopping = false;
      stopBtn.disabled = false;
      open = { leave: onLeave };
      window.addEventListener("hashchange", onLeave, { once: true });
    }
  };
  const onLeave = () => void finish(true);
  const onHide = () => void rec.stop();
  stopBtn.addEventListener("click", () => void finish(false));
  window.addEventListener("hashchange", onLeave, { once: true });
  window.addEventListener("pagehide", onHide, { once: true });
  open = { leave: onLeave };

  replace(
    ctx.el,
    h("h1", {}, icon("mic"), " ", tt("record.recording", { language: nativeName(speechLang) })),
    h(
      "div",
      { class: "chips" },
      earChip,
      h("span", { class: "chip" }, icon("shield"), tt("record.audioNeverShort")),
    ),
    h(
      "section",
      { class: "card stack" },
      h("div", { class: "row" }, mic, h("div", { class: "level", "aria-hidden": "true" }, level)),
      hearing,
      interim,
      trouble,
      stopBtn,
      saving,
    ),
    h("section", { class: "card stack" }, h("h2", {}, tt("item.words")), words),
    h("section", { class: "card" }, typeForm),
  );
  earcon.start();
  try {
    await rec.start();
  } catch (err) {
    // The microphone did not open: she can still type, and Stop saves what she typed.
    trouble.textContent = tt(TROUBLE_KEY[micTrouble(err)]);
    earChip.replaceChildren(icon("keyboard"), earText("none", ctx, tt));
    mic.setAttribute("data-state", "blocked");
  }
}
