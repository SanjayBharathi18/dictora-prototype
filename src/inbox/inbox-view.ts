import { api, ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { toast } from "../lib/toast.ts";
import { isDictationBurst } from "../voice/burst.ts";
import { listenOnceCloud } from "../voice/cloud.ts";
import { stopSpeaking } from "../voice/speak.ts";
import { listenOnce, speechRecognitionAvailable } from "../voice/webspeech.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { InboxItem, InboxResponse, ReplyPreview } from "../../shared/schemas/patient.ts";
import {
  askedByLine,
  englishLine,
  kindLine,
  needsPreview,
  patientLine,
  previewNote,
  quoteLines,
  statusLine,
  whenText,
} from "./inbox-text.ts";

/** How long the mic stays open for one part of a reply. */
const LISTEN_MS = 20_000;

type Source = "voice" | "wispr" | "typed";

/** The header's open count (shell.ts) after a reply or a seen alert. */
function refreshCount(): void {
  void api<{ open: number }>("GET", "/doctor/inbox/count")
    .then(({ open }) => {
      const badge = document.querySelector<HTMLElement>("[data-inbox-count]");
      if (!badge) return;
      badge.hidden = open === 0;
      replace(badge, String(open));
    })
    .catch(() => undefined);
}

function signInHint(): HTMLElement {
  return h(
    "section",
    { class: "card stack" },
    h("h2", {}, icon("stethoscope"), " Sign in to see your patients' questions"),
    h(
      "p",
      {},
      "Use ",
      h("strong", {}, "Demo sign-in"),
      " at the top right and pick a doctor (for example Dr Vikram Shetty or Dr Ananya Rao). Questions your patients' app sent to that doctor, and emergency alerts about their patients, appear here.",
    ),
  );
}

/**
 * `/inbox/` (CH-12.R6): the signed-in doctor's emergency alerts and the questions forwarded to them, each with
 * her words, the English, and the record lines it is about. The doctor replies in English by the mic, Wispr
 * Flow or typing; Preview shows what she will read (her language and its back-translation, or the English with
 * a note when there is no key), and Send stores exactly that.
 */
export async function renderInbox(el: HTMLElement, cfg: AppConfig): Promise<void> {
  const title = h("h1", {}, icon("message"), " Patient questions");
  const intro = h(
    "p",
    { class: "muted" },
    "Questions your patients' app sent to you, and emergency alerts about your patients. The app never answers a treatment question itself. Reply in English; she gets it in her language.",
  );
  if (!cfg.signedInDoctor) return replace(el, title, intro, signInHint());
  let items: InboxItem[];
  try {
    items = (await api<InboxResponse>("GET", "/doctor/inbox")).items;
  } catch (err) {
    if (err instanceof ApiErr && err.status === 401) return replace(el, title, intro, signInHint());
    throw err;
  }

  const list = h("div", { class: "stack" });
  const draw = () =>
    replace(
      list,
      ...(items.length
        ? items.map(card)
        : [h("p", { class: "empty" }, "Nothing yet. When a patient's question needs you, it appears here.")]),
    );
  const update = (item: InboxItem) => {
    items = items.map((i) => (i.id === item.id ? item : i));
    draw();
    refreshCount();
  };

  function card(item: InboxItem): HTMLElement {
    const status = statusLine(item);
    const english = englishLine(item);
    const asked = askedByLine(item);
    const quotes = quoteLines(item);
    const seen =
      item.kind === "alert" && item.status === "new"
        ? h(
            "button",
            {
              class: "btn sm",
              type: "button",
              onclick: () =>
                void api("POST", `/doctor/inbox/${encodeURIComponent(item.id)}/seen`, {}).then(() =>
                  update({ ...item, status: "seen" }),
                ),
            },
            icon("check"),
            "Mark as seen",
          )
        : null;
    return h(
      "article",
      { class: "card stack", "data-id": item.id, "aria-label": `${kindLine(item)}: ${item.patient.name}` },
      h(
        "div",
        { class: "row between" },
        h(
          "div",
          { class: "chips" },
          h(
            "span",
            { class: `chip ${item.kind === "alert" ? "danger" : "info"}` },
            icon(item.kind === "alert" ? "octagon" : "message"),
            kindLine(item),
          ),
          h("span", { class: `chip ${status.tone}` }, status.text),
          item.demo ? h("span", { class: "badge scripted" }, "Demo data") : null,
        ),
        h("small", { class: "muted" }, whenText(item.at)),
      ),
      h("p", {}, h("strong", {}, patientLine(item)), asked ? ` · ${asked}` : ""),
      h("blockquote", { lang: item.lang.slice(0, 2) }, item.text),
      english ? h("p", { class: item.english ? "" : "muted" }, english) : null,
      quotes.length
        ? h(
            "div",
            { class: "stack" },
            h("strong", {}, "From her record"),
            h(
              "ul",
              { class: "me-lines" },
              ...quotes.map((q) =>
                h("li", {}, h("small", { class: "muted" }, q.label), h("br"), `“${q.quote}”`),
              ),
            ),
          )
        : null,
      item.replies.length
        ? h(
            "ul",
            { class: "me-lines", "aria-label": "Your replies" },
            ...item.replies.map((r) =>
              h(
                "li",
                {},
                h("small", { class: "muted" }, `You replied · ${whenText(r.at)}`),
                h("br"),
                r.text,
                r.translated ? h("p", { lang: r.lang.slice(0, 2) }, r.translated) : null,
                r.translated ? null : h("small", { class: "muted" }, "Sent in English"),
              ),
            ),
          )
        : null,
      seen ? h("div", { class: "row" }, seen) : null,
      composer(item),
    );
  }

  function composer(item: InboxItem): HTMLElement {
    const id = `reply-${item.id}`;
    let source: Source = "typed";
    let preview: ReplyPreview | null = null;
    let previewed: string | null = null;
    let listening: AbortController | null = null;
    const box = h("textarea", {
      id,
      rows: 3,
      placeholder: "Type, dictate with Wispr Flow, or press the mic",
      autocomplete: "off",
      lang: "en",
    });
    const status = h("p", { class: "mic-label", role: "status" });
    const shown = h("div", { class: "stack", "aria-live": "polite" });
    const previewBtn = h("button", { class: "btn", type: "button" }, icon("languages"), "Preview");
    const sendBtn = h(
      "button",
      { class: "btn primary", type: "button", disabled: true },
      icon("send"),
      "Send",
    );
    const sync = () => {
      const stale = needsPreview(box.value, previewed);
      sendBtn.disabled = stale || !preview;
      if (stale && preview) {
        preview = null;
        replace(shown);
      }
    };
    box.addEventListener("input", (e) => {
      const ie = e as InputEvent;
      if (isDictationBurst(ie.inputType, ie.data ?? ie.dataTransfer?.getData("text/plain"))) source = "wispr";
      else if (source !== "wispr" && source !== "voice") source = "typed";
      sync();
    });

    const mic = h(
      "button",
      { class: "mic", type: "button", "aria-label": "Dictate the reply with the in-app mic" },
      icon("mic"),
    );
    mic.addEventListener("click", () => void dictate());
    async function dictate(): Promise<void> {
      if (listening) return listening.abort();
      stopSpeaking();
      const cloud = cfg.sttProvider === "cloud";
      if (!cloud && !speechRecognitionAvailable())
        return replace(status, "No speech recognition in this browser: type or use Wispr Flow.");
      const ctl = new AbortController();
      listening = ctl;
      mic.dataset["state"] = "listening";
      replace(status, "Listening… speak your reply in English.");
      const before = box.value.trim();
      let micFailed = false;
      let heard: string | null = null;
      try {
        if (cloud) {
          const r = await listenOnceCloud("en-IN", LISTEN_MS, {
            mode: "dictation",
            signal: ctl.signal,
            onStatus: () => {
              mic.dataset["state"] = "processing";
              replace(status, "Transcribing…");
            },
            onMicError: () => (micFailed = true),
          });
          heard = r ? r.english.trim() || r.text.trim() : null;
        } else {
          heard = await listenOnce(
            "en-IN",
            LISTEN_MS,
            (interim) => (box.value = before ? `${before} ${interim}` : interim),
            ctl.signal,
            () => (micFailed = true),
          );
        }
      } finally {
        mic.dataset["state"] = "";
        listening = null;
      }
      if (micFailed) return replace(status, "The microphone is blocked: allow it in the browser, or type.");
      if (!heard?.trim()) {
        box.value = before;
        return replace(status, "Didn't catch that. Press the mic and try again.");
      }
      box.value = before ? `${before} ${heard.trim()}` : heard.trim();
      source = "voice";
      replace(status, "");
      sync();
      box.focus({ preventScroll: true });
    }

    previewBtn.addEventListener("click", () => void doPreview());
    async function doPreview(): Promise<void> {
      const text = box.value.trim();
      if (!text) return replace(status, "Write or say the reply first.");
      previewBtn.disabled = true;
      replace(status, "Preparing the preview…");
      try {
        const p = await api<ReplyPreview>(
          "POST",
          `/doctor/inbox/${encodeURIComponent(item.id)}/preview`,
          { text },
          { timeoutMs: 35_000 },
        );
        preview = p;
        previewed = text;
        replace(status, "");
        replace(
          shown,
          h("p", { class: p.mode === "live" ? "" : "muted" }, icon("info"), " ", previewNote(p)),
          p.translated
            ? h(
                "ul",
                { class: "me-lines" },
                h(
                  "li",
                  {},
                  h("small", { class: "muted" }, "She will read"),
                  h("br"),
                  h("span", { lang: p.lang.slice(0, 2) }, p.translated),
                ),
                h(
                  "li",
                  {},
                  h("small", { class: "muted" }, "Back to English (machine)"),
                  h("br"),
                  p.backTranslation ?? "",
                ),
              )
            : null,
        );
        sync();
      } catch (err) {
        replace(
          status,
          err instanceof ApiErr ? `${err.message} ${err.hint}` : "The preview failed. Try again.",
        );
      } finally {
        previewBtn.disabled = false;
      }
    }

    sendBtn.addEventListener("click", () => void doSend());
    async function doSend(): Promise<void> {
      const text = box.value.trim();
      if (!preview || needsPreview(text, previewed)) return replace(status, "Press Preview first.");
      sendBtn.disabled = true;
      try {
        const res = await api<{ item: InboxItem }>(
          "POST",
          `/doctor/inbox/${encodeURIComponent(item.id)}/reply`,
          {
            text,
            source,
            translated: preview.translated,
            backTranslation: preview.backTranslation,
            token: preview.token,
          },
        );
        toast(`Sent. ${item.patient.name || "She"} will see it in her app.`);
        update(res.item);
      } catch (err) {
        if (err instanceof ApiErr && err.code === "preview_stale") {
          preview = null;
          previewed = null;
          replace(shown);
        }
        replace(status, err instanceof ApiErr ? `${err.message} ${err.hint}` : "Sending failed. Try again.");
        sync();
      }
    }

    const open = item.kind === "forward" ? item.status === "open" : item.status === "new";
    return h(
      "details",
      { open: open || null },
      h("summary", {}, item.replies.length ? "Reply again" : "Reply"),
      h(
        "div",
        { class: "stack" },
        h("label", { for: id }, h("strong", {}, "Your reply in English")),
        box,
        h(
          "p",
          { class: "muted" },
          h("span", { class: "chip info" }, icon("mic"), "Wispr Flow ready"),
          " Hold ",
          h("kbd", {}, "Ctrl"),
          "+",
          h("kbd", {}, "Win"),
          " (Mac: ",
          h("kbd", {}, "Fn"),
          ") to dictate with Wispr Flow, or press the mic.",
        ),
        h(
          "div",
          { class: "row between" },
          h("div", { class: "row" }, mic, status),
          h("div", { class: "row" }, previewBtn, sendBtn),
        ),
        shown,
      ),
    );
  }

  draw();
  replace(el, title, intro, list);
}
