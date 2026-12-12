import { ApiErr } from "../lib/api.ts";
import { h, icon } from "../lib/dom.ts";
import { toast } from "../lib/toast.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { AccessStatus, ConsultStarted, GuestNoteSaved } from "../../shared/schemas/record.ts";
import type { Access } from "./access.ts";
import { createMic } from "./mic.ts";

const failure = (err: unknown) =>
  err instanceof ApiErr ? `${err.message} ${err.hint}` : "Something went wrong. Try again.";

/**
 * Adding to her record (R6): a signed-in Dictora doctor starts a consult at their hospital (the normal consult
 * screen, with its consent, read-back and confirm gates); a guest adds a note, typed, dictated with Wispr Flow
 * or said into the mic, saved with its "guest" label (C19).
 */
export function actionsView(
  access: Access,
  cfg: AppConfig,
  status: AccessStatus,
  onNoteSaved: () => void,
): HTMLElement | null {
  if (status.canConsult) {
    const error = h("p", { class: "error-text", role: "alert" });
    const hospital = status.claimer.hospital ?? "your hospital";
    // Her token already open today (not confirmed yet): the button opens that visit again, not a new token.
    const open = status.openVisit;
    const start = h(
      "button",
      { class: "btn primary lg", type: "button" },
      icon("stethoscope"),
      open ? `Continue the consult (token ${open.tokenNo})` : "Start a consult",
    );
    start.addEventListener("click", () => {
      start.disabled = true;
      error.textContent = "";
      void access
        .call<ConsultStarted>("POST", "/consult", {})
        .then((r) => {
          toast(`Token ${r.tokenNo}: opening the consult.`);
          location.href = r.url;
        })
        .catch((err: unknown) => {
          error.textContent = failure(err);
          start.disabled = false;
        });
    });
    return h(
      "section",
      { class: "card stack" },
      h("h2", {}, icon("stethoscope"), " See her today"),
      h(
        "p",
        {},
        open
          ? `Token ${open.tokenNo} is already open for her today at ${hospital}, not yet confirmed. Continue it in your consult screen; her consent and the read-back come first, as always.`
          : `A visit for her at ${hospital} with the next token, opened in your consult screen. Her consent and the read-back come first, as always.`,
      ),
      h("div", { class: "row" }, start),
      error,
    );
  }
  if (!status.canNote) return null;

  const text = h("textarea", {
    id: "guest-note",
    rows: 5,
    maxlength: 4000,
    placeholder: "Type or dictate your note for her record…",
    autocomplete: "off",
  });
  const error = h("p", { class: "error-text", role: "alert" });
  const save = h(
    "button",
    { class: "btn primary", type: "submit" },
    icon("check"),
    "Save the note to her record",
  );
  const form = h(
    "form",
    { class: "card stack", novalidate: true },
    h("h2", {}, icon("pencil"), " Add a note to her record"),
    h(
      "p",
      { class: "small muted" },
      `It is saved in her record as "Note by ${status.claimer.name} (guest, ${status.claimer.hospital ?? ""}) · not through Dictora". She and the doctors she shares with will see it.`,
    ),
    h("label", { class: "field", for: "guest-note" }, "Your note", text),
    createMic(cfg, {
      id: "note-mic",
      label: "Dictate the note with the in-app mic",
      onHeard: (heard) => {
        text.value = text.value.trim() ? `${text.value.trim()} ${heard}` : heard;
      },
    }),
    error,
    h("div", { class: "row" }, save),
  );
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
        toast(`Saved to her record: ${r.label.text}`);
        onNoteSaved();
      })
      .catch((err: unknown) => (error.textContent = failure(err)))
      .finally(() => (save.disabled = false));
  });
  return form;
}
