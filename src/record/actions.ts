import { ApiErr } from "../lib/api.ts";
import { h, icon } from "../lib/dom.ts";
import { toast } from "../lib/toast.ts";
import { cta } from "../lib/ui.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { AccessStatus, ConsultStarted, GuestNoteSaved } from "../../shared/schemas/record.ts";
import type { Access } from "./access.ts";
import { createMic } from "./mic.ts";

const failure = (err: unknown) =>
  err instanceof ApiErr ? `${err.message} ${err.hint}` : "Something went wrong. Try again.";

/** The Wispr Flow hint every dictation box carries (docs/safety.md). */
const wisprHint = (id: string) =>
  h(
    "div",
    { class: "hint", id },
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
      ") to dictate with Wispr Flow",
    ),
  );

/** A Dictora doctor sees her today: a visit at their hospital, in the normal consult screen and its gates. */
function consultCard(access: Access, status: AccessStatus): HTMLElement {
  const error = h("p", { class: "rec-error", role: "alert" });
  const hospital = status.claimer.hospital ?? "your hospital";
  // Her token already open today (not confirmed yet): the button opens that visit again, not a new token.
  const open = status.openVisit;
  const start = cta(open ? "Continue the consult" : "Start a consult", {
    id: "start-consult",
    class: "lg block",
  });
  start.addEventListener("click", () => {
    if (start instanceof HTMLButtonElement) start.disabled = true;
    error.textContent = "";
    void access
      .call<ConsultStarted>("POST", "/consult", {})
      .then((r) => {
        toast(`Token ${r.tokenNo}: opening the consult.`);
        location.href = r.url;
      })
      .catch((err: unknown) => {
        if (err instanceof ApiErr && err.status === 403) return;
        error.textContent = failure(err);
        if (start instanceof HTMLButtonElement) start.disabled = false;
      });
  });
  return h(
    "section",
    { class: "side-card rec-act", "aria-labelledby": "act-title" },
    h("h2", { id: "act-title" }, "See her today"),
    h(
      "dl",
      { class: "kv" },
      h("dt", {}, "Hospital"),
      h("dd", {}, hospital),
      h("dt", {}, "Token"),
      h(
        "dd",
        {},
        open
          ? [
              h("span", { class: "token" }, h("small", {}, "TOKEN"), h("b", {}, String(open.tokenNo))),
              " open today",
            ]
          : "The next one",
      ),
    ),
    start,
    h("p", { class: "why" }, "Her consent and the read-back come first."),
    error,
  );
}

/**
 * A guest adds a note: typed, dictated with Wispr Flow or said into the mic, saved with its "guest" label.
 * The note is written in a dialog, so the record stays in view behind it.
 */
function noteCard(
  access: Access,
  cfg: AppConfig,
  status: AccessStatus,
  onNoteSaved: () => void,
): HTMLElement {
  const text = h("textarea", {
    id: "guest-note",
    rows: 6,
    maxlength: 4000,
    placeholder: "Type or dictate your note for her record",
    autocomplete: "off",
    "aria-describedby": "guest-note-hint",
  });
  const error = h("p", { class: "rec-error", role: "alert" });
  const save = h("button", { class: "btn primary", type: "submit" }, icon("check"), "Save the note");
  const close = h("button", { class: "icon-btn", type: "button", "aria-label": "Close" }, icon("x"));
  const cancel = h("button", { class: "btn ghost", type: "button" }, "Cancel");
  const who = `${status.claimer.name} (guest${status.claimer.hospital ? `, ${status.claimer.hospital}` : ""})`;
  const mic = createMic(cfg, {
    id: "note-mic",
    label: "Dictate the note with the in-app mic",
    onHeard: (heard) => {
      text.value = text.value.trim() ? `${text.value.trim()} ${heard}` : heard;
    },
  });
  const form = h(
    "form",
    { novalidate: true },
    h(
      "header",
      { class: "rec-dialog-head" },
      h("h2", { id: "note-title" }, "Add a note to her record"),
      close,
    ),
    h(
      "p",
      { class: "small muted" },
      `It is saved as a note by ${who}, not through Dictora. She and the doctors she shares with see it.`,
    ),
    h(
      "div",
      { class: "dictation" },
      h("label", { class: "visually-hidden", for: "guest-note" }, "Your note"),
      text,
      wisprHint("guest-note-hint"),
    ),
    mic.el,
    error,
    h("div", { class: "row end" }, cancel, save),
  );
  const dialog = h("dialog", { class: "rec-note", "aria-labelledby": "note-title" }, form);
  close.addEventListener("click", () => dialog.close());
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => mic.cancel());
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const note = text.value.trim();
    if (note.length < 2) {
      error.textContent = "Write the note first.";
      text.focus();
      return;
    }
    save.disabled = true;
    error.textContent = "";
    void access
      .call<GuestNoteSaved>("POST", "/notes", { text: note })
      .then((r) => {
        text.value = "";
        dialog.close();
        toast(`Saved to her record: ${r.label.text}`);
        onNoteSaved();
      })
      .catch((err: unknown) => (error.textContent = failure(err)))
      .finally(() => (save.disabled = false));
  });

  const add = h(
    "button",
    { class: "btn primary lg block", type: "button", id: "add-note" },
    icon("pencil"),
    "Add a note",
  );
  add.addEventListener("click", () => {
    dialog.showModal();
    text.focus();
  });
  return h(
    "section",
    { class: "side-card rec-act", "aria-labelledby": "act-title" },
    h("h2", { id: "act-title" }, "Add to her record"),
    h(
      "dl",
      { class: "kv" },
      h("dt", {}, "You"),
      h("dd", {}, `${status.claimer.name}, guest`),
      status.claimer.hospital ? [h("dt", {}, "Hospital"), h("dd", {}, status.claimer.hospital)] : null,
    ),
    add,
    h("p", { class: "why" }, "Saved as a note by a guest, not through Dictora."),
    // In the card, not the body: when the page is replaced (she stopped sharing), the dialog goes with it.
    dialog,
  );
}

/** The record's one main action, in its side card: see her today (a Dictora doctor), or add a note (a guest). */
export function actionCard(
  access: Access,
  cfg: AppConfig,
  status: AccessStatus,
  onNoteSaved: () => void,
): HTMLElement | null {
  if (status.canConsult) return consultCard(access, status);
  if (status.canNote) return noteCard(access, cfg, status, onNoteSaved);
  return null;
}
