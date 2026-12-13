import { api, ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { toast } from "../lib/toast.ts";
import { flip } from "../lib/ui.ts";
import { isDictationBurst } from "../voice/burst.ts";
import { listenOnceCloud } from "../voice/cloud.ts";
import { stopSpeaking } from "../voice/speak.ts";
import { listenOnce, speechRecognitionAvailable } from "../voice/webspeech.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { InboxItem, InboxResponse, ReplyPreview } from "../../shared/schemas/patient.ts";
import {
  aboutLine,
  askedByLine,
  englishLine,
  inboxOrder,
  kindLine,
  needsPreview,
  needsYou,
  previewNote,
  quoteLines,
  snippet,
  statusLine,
  shortWhen,
  waitingLine,
  whenText,
} from "./inbox-text.ts";
import { provenance } from "../record/source.ts";

/** How long the mic stays open for one part of a reply. */
const LISTEN_MS = 20_000;
/** New questions and alerts show up without a reload. */
const POLL_MS = 20_000;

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

/** The queue's greeting head: "Inbox", and one line that says what waits (kept current as items change). */
function pageHead(line: string): { el: HTMLElement; set(text: string): void } {
  const p = h("p", { role: "status" }, line);
  return {
    el: h("section", { class: "dgreet ib-head" }, h("h1", {}, "Inbox"), p),
    set: (text) => {
      if (p.textContent !== text) p.textContent = text;
    },
  };
}

function signInHint(): HTMLElement {
  return h(
    "section",
    { class: "panel ib-signin enter", "aria-labelledby": "ib-signin-title" },
    h("h2", { id: "ib-signin-title" }, "Sign in as a doctor"),
    h(
      "p",
      {},
      "Pick a doctor under Demo sign-in, in the menu at the top right, for example Dr Vikram Shetty.",
    ),
    h(
      "button",
      { class: "btn primary lg", type: "button", popovertarget: "header-menu" },
      icon("stethoscope"),
      "Open the menu",
    ),
  );
}

/**
 * `/inbox/`: the signed-in doctor's emergency alerts and the questions forwarded to them. A list on
 * the left (new alerts, then questions waiting for a reply, then the rest) and the open item on the right: her
 * words, the English, and the record lines it is about. The doctor replies in English by the mic, Wispr Flow or
 * typing; Preview shows what she will read (her language and its back-translation, or the English with a note
 * when there is no key), and Send stores exactly that.
 */
export async function renderInbox(el: HTMLElement, cfg: AppConfig): Promise<void> {
  const signedOut = () =>
    replace(
      el,
      pageHead("Questions your patients' app sends you, and emergency alerts about them.").el,
      signInHint(),
    );
  if (!cfg.signedInDoctor) return signedOut();
  let items: InboxItem[];
  try {
    items = inboxOrder((await api<InboxResponse>("GET", "/doctor/inbox")).items);
  } catch (err) {
    if (err instanceof ApiErr && err.status === 401) return signedOut();
    throw err;
  }

  const hashId = () => decodeURIComponent(location.hash.slice(1));
  let selected: string | null = items.some((i) => i.id === hashId()) ? hashId() : (items[0]?.id ?? null);
  const head = pageHead(waitingLine(items));
  const listPane = h("nav", { class: "ib-list-pane", "aria-label": "Questions and alerts" });
  const detail = h("div", { class: "ib-detail-pane" });
  /** Each item's row: the same <li> across repaints, so a row that moves can slide (FLIP). */
  const rowItems = new Map<string, HTMLLIElement>();
  const rows = new Map<string, HTMLElement>();
  /** Unsent replies by item: switching items never loses one. */
  const drafts = new Map<string, string>();
  /** Whether the open item's composer is in use: then a refresh leaves it alone. */
  let composerBusy = () => false;
  /** Closes the open reply box's mic, if it listens: the mic never stays open for a box that is gone or folded. */
  let cancelMic = () => {};

  const row = (item: InboxItem): HTMLLIElement => {
    const alert = item.kind === "alert";
    const btn = h(
      "button",
      {
        type: "button",
        class: "qrow ib-row",
        "data-id": item.id,
        "data-kind": item.kind,
        "data-needs": String(needsYou(item)),
        "aria-current": item.id === selected ? "true" : null,
        onclick: () => select(item.id),
      },
      h(
        "span",
        { class: "ib-tile", "aria-hidden": "true" },
        icon(alert ? "siren" : "message", { fill: alert }),
      ),
      h(
        "span",
        { class: "ib-row-main" },
        h(
          "span",
          { class: "ib-row-top" },
          h("span", { class: "nm" }, item.patient.name || "Patient"),
          h("time", { class: "wait mono", datetime: item.at, title: whenText(item.at) }, shortWhen(item.at)),
        ),
        h(
          "span",
          { class: "ib-row-kind" },
          needsYou(item)
            ? [h("span", { class: "ib-dot" }), h("span", { class: "visually-hidden" }, "Needs you: ")]
            : null,
          kindLine(item),
        ),
        h(
          "span",
          { class: "facts ib-row-snip", lang: item.english ? "en" : item.lang.slice(0, 2) },
          snippet(item),
        ),
      ),
    );
    rows.set(item.id, btn);
    let li = rowItems.get(item.id);
    if (!li) rowItems.set(item.id, (li = h("li", {})));
    replace(li, btn);
    return li;
  };

  const drawList = (animate = false) => {
    const before = [...rowItems.values()].filter((li) => li.isConnected);
    const paint = () => {
      rows.clear();
      const now = items.filter(needsYou);
      const earlier = items.filter((i) => !needsYou(i));
      const group = (title: string, list: InboxItem[]) =>
        list.length
          ? [h("h2", { class: "qlabel" }, title), h("ul", { class: "qlist ib-list" }, list.map(row))]
          : [];
      replace(listPane, ...group("Needs you", now), ...group("Earlier", earlier));
      head.set(waitingLine(items));
    };
    if (!animate) return paint();
    // A row that moves (answered, seen) slides to its new place instead of jumping; a new one arrives.
    flip(before, paint);
    for (const li of rowItems.values())
      if (li.isConnected && !before.includes(li)) li.classList.add("new-item");
  };

  /** Opens an item. A click arrives softly; arrow keys switch at once (nothing animates on repeated keys). */
  const select = (id: string, animate = true) => {
    if (selected === id && detail.firstElementChild) return;
    selected = id;
    history.replaceState(null, "", `#${encodeURIComponent(id)}`);
    for (const [rid, b] of rows) b.setAttribute("aria-current", String(rid === id));
    drawDetail(animate);
  };

  const update = (item: InboxItem) => {
    items = inboxOrder(items.map((i) => (i.id === item.id ? item : i)));
    drawList(true);
    drawDetail(false);
    refreshCount();
  };

  // Arrow keys move through the list; Enter or a click opens the row.
  listPane.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = [...listPane.querySelectorAll<HTMLButtonElement>(".ib-row")];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    const next = all[Math.max(0, Math.min(all.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))];
    next?.focus();
    if (next?.dataset["id"]) select(next.dataset["id"], false);
  });

  function drawDetail(animate = true): void {
    const item = items.find((i) => i.id === selected);
    cancelMic();
    cancelMic = () => {};
    composerBusy = () => false;
    if (!item) {
      replace(
        detail,
        h("div", { class: "panel ib-pick" }, h("p", { class: "why" }, "Pick a question or an alert.")),
      );
      return;
    }
    const v = view(item);
    if (animate) v.classList.add("enter");
    replace(detail, v);
  }

  function view(item: InboxItem): HTMLElement {
    const status = statusLine(item);
    const english = englishLine(item);
    const asked = askedByLine(item);
    const quotes = quoteLines(item);
    const alert = item.kind === "alert";
    const seen =
      alert && item.status === "new"
        ? h(
            "button",
            {
              class: "btn sm outline",
              type: "button",
              onclick: (e: Event) => {
                const b = e.currentTarget as HTMLButtonElement;
                b.disabled = true;
                void api("POST", `/doctor/inbox/${encodeURIComponent(item.id)}/seen`, {})
                  .then(() => {
                    toast("Marked as seen.");
                    update({ ...item, status: "seen" });
                  })
                  .catch((err: unknown) => {
                    b.disabled = false;
                    toast(
                      err instanceof ApiErr ? `${err.message} ${err.hint}` : "Couldn't mark it as seen.",
                      { tone: "danger" },
                    );
                  });
              },
            },
            icon("check"),
            "Mark as seen",
          )
        : null;
    const compose = composer(item);
    const label = alert ? "She said" : asked ? "They asked" : "She asked";
    return h(
      "article",
      { class: "panel ib-detail", "data-id": item.id, "aria-labelledby": "ib-title" },
      h(
        "div",
        { class: "row-h ib-detail-head" },
        h(
          "div",
          {},
          h("h2", { id: "ib-title", tabindex: "-1" }, item.patient.name || "Patient"),
          h(
            "p",
            { class: "facts" },
            [aboutLine(item), asked].filter(Boolean).join(". "),
            ". ",
            h("span", { class: "mono" }, whenText(item.at)),
          ),
        ),
        h(
          "div",
          { class: "chips2" },
          alert
            ? h("span", { class: "badge danger" }, icon("siren", { fill: true }), kindLine(item))
            : h("span", { class: "badge info" }, icon("message"), kindLine(item)),
          h(
            "span",
            { class: `badge ${status.tone === "verified" ? "ok" : status.tone}`.trim() },
            status.text,
          ),
        ),
      ),
      alert
        ? h(
            "div",
            { class: "emer ib-emer", role: "note" },
            h("b", {}, "Her app told her at once to go to the nearest hospital now, or call 108."),
            h("p", {}, "This alert went to each of her doctors. Dictora answered nothing else."),
            seen,
          )
        : null,
      h(
        "dl",
        { class: "kv ib-kv" },
        h("dt", {}, label),
        h(
          "dd",
          {},
          h("blockquote", { class: "ib-said", lang: item.lang.slice(0, 2) }, item.text),
          english ? h("p", { class: item.english ? "ib-english" : "ib-english why" }, english) : null,
        ),
        quotes.length
          ? [
              h("dt", {}, "Her record"),
              h(
                "dd",
                {},
                h(
                  "ul",
                  { class: "ib-quotes" },
                  quotes.map((q) => h("li", {}, h("q", {}, q.quote), provenance(q.key, q.label))),
                ),
              ),
            ]
          : null,
        item.replies.length
          ? [
              h("dt", {}, item.replies.length === 1 ? "Your reply" : "Your replies"),
              h(
                "dd",
                {},
                h(
                  "ol",
                  { class: "ib-replies" },
                  item.replies.map((r) =>
                    h(
                      "li",
                      {},
                      h("p", {}, r.text),
                      r.translated
                        ? h("p", { class: "ib-translated", lang: r.lang.slice(0, 2) }, r.translated)
                        : null,
                      h(
                        "p",
                        { class: "why" },
                        h("span", { class: "mono" }, whenText(r.at)),
                        ". ",
                        r.translated
                          ? `Sent in ${languageName(r.lang)}.`
                          : r.lang === "en-IN"
                            ? "She reads English."
                            : `Sent in English, with a note in ${languageName(r.lang)}.`,
                      ),
                    ),
                  ),
                ),
              ),
            ]
          : null,
      ),
      item.replies.length || (alert && item.status !== "new")
        ? again(item.replies.length ? "Reply again" : "Reply", compose)
        : compose,
    );
  }

  /** "Reply again": the reply box, folded away; folding it closes its mic. */
  function again(label: string, compose: HTMLElement): HTMLElement {
    const fold = h("details", { class: "ib-again" }, h("summary", {}, icon("message"), label), compose);
    fold.addEventListener("toggle", () => {
      if (!fold.open) cancelMic();
    });
    return fold;
  }

  function composer(item: InboxItem): HTMLElement {
    const id = `reply-${item.id}`;
    let source: Source = "typed";
    let preview: ReplyPreview | null = null;
    let previewed: string | null = null;
    let listening: { ctl: AbortController; cancelled: boolean } | null = null;
    const box = h("textarea", {
      id,
      rows: 4,
      placeholder: "Type, dictate with Wispr Flow, or press the mic",
      autocomplete: "off",
      lang: "en",
      "aria-describedby": `${id}-hint`,
    });
    box.value = drafts.get(item.id) ?? "";
    const status = h("span", { class: "rec-mic-status", role: "status" });
    const shown = h("div", { class: "ib-preview", "aria-live": "polite" });
    const previewBtn = h("button", { class: "btn", type: "button" }, icon("languages"), "Preview");
    const sendBtn = h(
      "button",
      { class: "btn primary", type: "submit", disabled: true },
      icon("send"),
      "Send",
    );
    composerBusy = () => Boolean(box.value.trim()) || listening !== null || document.activeElement === box;
    const sync = () => {
      const stale = needsPreview(box.value, previewed);
      sendBtn.disabled = stale || !preview;
      sendBtn.title = sendBtn.disabled ? "Preview first, so you see what she will read" : "";
      if (stale && preview) {
        preview = null;
        replace(shown);
      }
    };
    box.addEventListener("input", (e) => {
      const ie = e as InputEvent;
      if (isDictationBurst(ie.inputType, ie.data ?? ie.dataTransfer?.getData("text/plain"))) source = "wispr";
      else if (source !== "wispr" && source !== "voice") source = "typed";
      drafts.set(item.id, box.value);
      sync();
    });

    const mic = h(
      "button",
      {
        class: "mic",
        type: "button",
        "aria-label": "Dictate the reply with the in-app mic",
        "aria-pressed": "false",
      },
      icon("mic", { fill: true }),
    );
    const micState = (state: "" | "listening" | "processing") => {
      mic.dataset["state"] = state;
      mic.setAttribute("aria-pressed", String(state !== ""));
    };
    mic.addEventListener("click", () => void dictate());
    cancelMic = () => {
      if (!listening) return;
      listening.cancelled = true;
      listening.ctl.abort();
    };
    async function dictate(): Promise<void> {
      if (listening) return listening.ctl.abort();
      stopSpeaking(); // no sound while a mic is open
      const cloud = cfg.sttProvider === "cloud";
      if (!cloud && !speechRecognitionAvailable())
        return replace(status, "No speech recognition in this browser. Type, or use Wispr Flow.");
      const run = { ctl: new AbortController(), cancelled: false };
      const ctl = run.ctl;
      listening = run;
      micState("listening");
      replace(status, "Listening… say your reply in English.");
      const before = box.value.trim();
      let micFailed = false;
      let heard: string | null;
      try {
        if (cloud) {
          const r = await listenOnceCloud("en-IN", LISTEN_MS, {
            mode: "dictation",
            signal: ctl.signal,
            onStatus: () => {
              micState("processing");
              replace(status, "Writing it down…");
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
        micState("");
        listening = null;
      }
      if (run.cancelled) {
        box.value = before;
        return replace(status, "");
      }
      if (micFailed) return replace(status, "The microphone is blocked. Allow it in the browser, or type.");
      if (!heard?.trim()) {
        box.value = before;
        return replace(status, ctl.signal.aborted ? "" : "Didn't catch that. Press the mic and try again.");
      }
      box.value = before ? `${before} ${heard.trim()}` : heard.trim();
      drafts.set(item.id, box.value);
      source = "voice";
      replace(status, "");
      sync();
      box.focus({ preventScroll: true });
    }

    previewBtn.addEventListener("click", () => void doPreview());
    async function doPreview(): Promise<void> {
      const text = box.value.trim();
      if (!text) {
        replace(status, "Write or say the reply first.");
        box.focus();
        return;
      }
      previewBtn.disabled = true;
      replace(status, "Preparing the preview…");
      replace(
        shown,
        h("div", { class: "rec-skel" }, h("span", { class: "skel" }), h("span", { class: "skel" })),
      );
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
          h(
            "div",
            { class: "ib-preview-card enter" },
            h("p", { class: "ib-preview-note" }, icon("info"), h("span", {}, previewNote(p))),
            p.translated
              ? h(
                  "dl",
                  {},
                  h("dt", {}, `She will read (${languageName(p.lang)})`),
                  h("dd", { lang: p.lang.slice(0, 2) }, p.translated),
                  h("dt", {}, "Back to English (machine)"),
                  h("dd", {}, p.backTranslation ?? ""),
                )
              : h("dl", {}, h("dt", {}, "She will read"), h("dd", { lang: "en" }, text)),
          ),
        );
        sync();
        sendBtn.focus({ preventScroll: true });
      } catch (err) {
        replace(shown);
        replace(
          status,
          err instanceof ApiErr ? `${err.message} ${err.hint}` : "The preview failed. Try again.",
        );
      } finally {
        previewBtn.disabled = false;
      }
    }

    const form = h(
      "form",
      { class: "ib-compose", novalidate: true },
      h("label", { class: "ib-compose-label", for: id }, "Your reply, in English"),
      h(
        "div",
        { class: "dictation" },
        box,
        h(
          "div",
          { class: "hint", id: `${id}-hint` },
          h("span", { class: "chip info ready" }, icon("mic"), "Wispr Flow ready"),
          h(
            "span",
            {},
            "Hold ",
            h("kbd", {}, "Ctrl"),
            "+",
            h("kbd", {}, "Win"),
            " (Mac: ",
            h("kbd", {}, "Fn"),
            ") to dictate with Wispr Flow, or press the mic",
          ),
        ),
      ),
      h(
        "div",
        { class: "ib-compose-bar" },
        h("div", { class: "rec-mic" }, mic, status),
        h("div", { class: "ib-compose-acts" }, previewBtn, sendBtn),
      ),
      shown,
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      void doSend();
    });
    async function doSend(): Promise<void> {
      const text = box.value.trim();
      if (!preview || needsPreview(text, previewed)) {
        replace(status, "Press Preview first, so you see what she will read.");
        return;
      }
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
        drafts.delete(item.id);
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
    return form;
  }

  /** New questions and alerts arrive without a reload; a draft in the reply box is never touched. */
  const poll = async () => {
    if (document.hidden || !listPane.isConnected) return;
    const fresh = inboxOrder((await api<InboxResponse>("GET", "/doctor/inbox")).items);
    const sig = (list: InboxItem[]) => list.map((i) => `${i.id}:${i.status}:${i.replies.length}`).join("|");
    if (sig(fresh) === sig(items)) return;
    const was = items.find((i) => i.id === selected);
    const before = selected;
    items = fresh;
    if (!selected || !items.some((i) => i.id === selected)) selected = items[0]?.id ?? null;
    drawList(true);
    const now = items.find((i) => i.id === selected);
    if (selected !== before || !was || (now && sig([now]) !== sig([was]) && !composerBusy()))
      drawDetail(false);
    refreshCount();
  };
  setInterval(() => void poll().catch(() => undefined), POLL_MS);
  document.addEventListener("visibilitychange", () => void poll().catch(() => undefined));

  if (!items.length) {
    replace(
      el,
      head.el,
      h(
        "section",
        { class: "panel ib-empty enter" },
        h("span", { class: "texture", "aria-hidden": "true" }),
        h("h2", {}, "Nothing here yet"),
        h("p", { class: "why" }, "When a patient's question needs you, or an alert comes in, it shows here."),
      ),
    );
    // The first item to arrive replaces the empty card with the two panes.
    const firstPoll = setInterval(() => {
      void api<InboxResponse>("GET", "/doctor/inbox")
        .then((r) => {
          if (!r.items.length || !el.isConnected) return;
          clearInterval(firstPoll);
          items = inboxOrder(r.items);
          selected = items[0]?.id ?? null;
          drawList();
          drawDetail();
          replace(el, head.el, h("div", { class: "ib" }, listPane, detail));
          refreshCount();
        })
        .catch(() => undefined);
    }, POLL_MS);
    return;
  }
  drawList();
  drawDetail();
  if (selected) history.replaceState(null, "", `#${encodeURIComponent(selected)}`);
  replace(el, head.el, h("div", { class: "ib" }, listPane, detail));
}
