import { api, ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { reducedMotion } from "../lib/ui.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { AccessStatus, ClaimResult } from "../../shared/schemas/record.ts";
import { ENDED, type Access } from "./access.ts";

/** The waiting page checks for her answer this often (her yes reaches the doctor within 3 s). */
const STATUS_MS = 2500;

/** A failed claim, in words. */
export function claimError(err: unknown): string {
  if (!(err instanceof ApiErr)) return "Something went wrong. Try again.";
  switch (err.code) {
    case "code_invalid": {
      const left = Number(err.data["triesLeft"] ?? 0);
      return left > 0
        ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.`
        : "That code is not right, and no tries are left. Wait 15 minutes, or scan the QR code on her phone.";
    }
    case "code_expired":
      return "That code has expired. Ask her to show a new one.";
    case "share_used":
      return "That code or QR was already used. Ask her to show a new one.";
    case "share_not_found":
      return "Nothing is shared with this QR. Ask her to show a new code.";
    case "guest_required":
      return "Type your name and hospital, so she knows who is asking.";
    case "invalid_body":
      return "Check your name and hospital: at least 2 letters each.";
    case "rate_limited":
      return "Too many tries from here. Wait a few minutes, then try again.";
    default:
      return `${err.message} ${err.hint}`;
  }
}

/** Digits only, at most 6, from what was typed or pasted ("482 913", "482-913"). */
export function codeDigits(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}

/** A page of one step (claim, waiting, ended), in the queue's language: the greeting head, then its two columns. */
function stepPage(
  title: string,
  lead: string,
  main: HTMLElement | null,
  side: HTMLElement | null,
): HTMLElement {
  return h(
    "section",
    { class: "rec-step enter" },
    h("section", { class: "dgreet" }, h("h1", {}, title), h("p", {}, lead)),
    main || side ? h("div", { class: "qgrid rec-step-grid" }, main, side) : null,
  );
}

/**
 * Who is asking, beside the claim and the wait: a signed-in doctor's name and hospital, which she hears before she
 * answers, or a guest's way to sign in first (the header's menu). Then what sharing means, in two rows.
 */
function askingAs(cfg: AppConfig): HTMLElement {
  const signed = cfg.signedInDoctor;
  return h(
    "aside",
    { class: "side-card rec-asking", "aria-labelledby": "asking-title" },
    h("h2", { id: "asking-title" }, signed ? "Asking as" : "Asking as a guest"),
    signed
      ? h(
          "dl",
          { class: "kv" },
          h("dt", {}, "Doctor"),
          h("dd", {}, signed.name),
          h("dt", {}, "Hospital"),
          h("dd", {}, signed.hospitalName),
        )
      : h(
          "button",
          { class: "btn block", type: "button", popovertarget: "header-menu" },
          icon("stethoscope"),
          "Sign in from the menu",
        ),
    h(
      "p",
      { class: "why" },
      signed
        ? "She hears your name before she answers."
        : "She hears the name and hospital you type, marked as not checked. Dictora doctors: sign in first, from the menu at the top right (Demo sign-in).",
    ),
    h("hr"),
    h(
      "dl",
      { class: "kv" },
      h("dt", {}, "She sees"),
      h("dd", {}, "Each part you open"),
      h("dt", {}, "It ends"),
      h("dd", {}, "After 24 hours, or when she stops it"),
    ),
  );
}

/**
 * Six boxes in JetBrains Mono over one real input (one-time-code, numeric): typing, a paste of "482 913" and the
 * phone's autofill all work, and a screen reader meets one labelled field. Accepted, they close into one shape.
 */
function codeBoxes(input: HTMLInputElement): { el: HTMLElement; draw(): void; done(): void } {
  const boxes = Array.from({ length: 6 }, () => h("span", { "aria-hidden": "true" }));
  const el = h("div", { class: "otp" }, boxes, input);
  const draw = () => {
    const v = codeDigits(input.value);
    if (input.value !== v) input.value = v;
    const focused = document.activeElement === input;
    boxes.forEach((b, i) => {
      const ch = v[i] ?? "";
      if (b.textContent !== ch) replace(b, ch ? h("b", {}, ch) : null);
      b.classList.toggle("cur", focused && i === Math.min(v.length, 5));
    });
  };
  for (const ev of ["input", "focus", "blur"]) input.addEventListener(ev, draw);
  // The caret always sits after the last digit: the boxes have no caret of their own.
  input.addEventListener("select", () => {
    const end = input.value.length;
    if (input.selectionStart !== input.selectionEnd) return;
    if (input.selectionStart !== end) input.setSelectionRange(end, end);
  });
  const done = () => {
    el.classList.add("done");
    el.append(h("i", { class: "done-tick", "aria-hidden": "true" }, icon("check")));
  };
  return { el, draw, done };
}

/**
 * The claim: the code she reads out, or her QR (`?t=`). A signed-in Dictora doctor claims as themself;
 * anyone else types a name and hospital, which she hears before she answers. Claiming only asks her.
 */
export function renderClaim(
  host: HTMLElement,
  opts: {
    cfg: AppConfig;
    token: string | null;
    error?: string;
    onClaimed: (r: ClaimResult) => void;
    /** With a QR token: forget it and type her code instead. */
    onUseCode?: () => void;
  },
): void {
  const signed = opts.cfg.signedInDoctor;
  const code = h("input", {
    id: "share-code",
    name: "code",
    inputmode: "numeric",
    autocomplete: "one-time-code",
    enterkeyhint: "go",
    maxlength: 16,
    spellcheck: "false",
    "aria-describedby": "claim-error",
  });
  const boxes = codeBoxes(code);
  const name = h("input", { id: "guest-name", name: "name", autocomplete: "name", maxlength: 80 });
  const hospital = h("input", {
    id: "guest-hospital",
    name: "hospital",
    autocomplete: "organization",
    maxlength: 120,
  });
  const error = h("p", { class: "rec-error", id: "claim-error", role: "alert" }, opts.error ?? "");
  const submit = h("button", { class: "btn primary lg block", type: "submit" }, "Ask her to share");

  const fail = (text: string, field: HTMLElement) => {
    error.textContent = text;
    field.setAttribute("aria-invalid", "true");
    if (field === code) {
      boxes.el.classList.remove("shake");
      void boxes.el.offsetWidth; // restart the shake
      boxes.el.classList.add("bad", "shake");
    }
    field.focus();
  };
  // Typing again clears the last error: the fields and the words.
  const clearBad = () => {
    for (const f of [code, name, hospital]) f.removeAttribute("aria-invalid");
    boxes.el.classList.remove("bad");
    error.textContent = "";
  };
  for (const f of [code, name, hospital]) f.addEventListener("input", clearBad);

  const form = h(
    "form",
    { class: "panel rec-claim", novalidate: true, "aria-labelledby": "claim-title" },
    h("div", { class: "row-h" }, h("h2", { id: "claim-title" }, opts.token ? "Her QR code" : "Her code")),
    opts.token
      ? h(
          "p",
          { class: "rec-qr-note" },
          icon("qr"),
          h("span", {}, "You opened the QR code on her phone. Ask her to share, and she answers there."),
        )
      : h(
          "div",
          { class: "field rec-code-field" },
          h("label", { for: "share-code" }, "The 6-digit code on her phone"),
          boxes.el,
        ),
    signed
      ? null
      : h(
          "div",
          { class: "form-grid" },
          h("label", { class: "field", for: "guest-name" }, "Your name", name),
          h("label", { class: "field", for: "guest-hospital" }, "Your hospital or clinic", hospital),
        ),
    error,
    submit,
    opts.token && opts.onUseCode
      ? h("button", { class: "btn ghost", type: "button", onclick: opts.onUseCode }, "Type her code instead")
      : null,
  );

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    error.textContent = "";
    clearBad();
    const digits = codeDigits(code.value);
    if (!opts.token && digits.length !== 6)
      return fail(
        digits.length
          ? `That is ${digits.length} of 6 digits. Type all 6 from her phone.`
          : "Type the 6-digit code from her phone.",
        code,
      );
    const body: Record<string, unknown> = opts.token ? { token: opts.token } : { code: digits };
    if (!signed) {
      const guest = { name: name.value.trim(), hospital: hospital.value.trim() };
      if (guest.name.length < 2) return fail("Type your name, so she knows who is asking.", name);
      if (guest.hospital.length < 2) return fail("Type your hospital or clinic.", hospital);
      body["guest"] = guest;
    }
    submit.disabled = true;
    replace(submit, icon("loader"), "Asking her…");
    submit.querySelector(".icon")?.classList.add("spin");
    void api<ClaimResult>("POST", "/record-access/claim", body)
      .then((r) => {
        if (!opts.token) boxes.done();
        // Let the boxes close into one shape before the next step replaces them.
        setTimeout(() => opts.onClaimed(r), opts.token || reducedMotion() ? 0 : 420);
      })
      .catch((err: unknown) => {
        submit.disabled = false;
        replace(submit, "Ask her to share");
        const wrongCode = err instanceof ApiErr && err.code === "code_invalid";
        if (wrongCode) code.value = "";
        boxes.draw();
        const text = claimError(err);
        if (err instanceof ApiErr && (err.code === "guest_required" || err.code === "invalid_body"))
          return fail(text, name);
        if (opts.token) {
          error.textContent = text;
          return;
        }
        fail(text, code);
      });
  });

  replace(
    host,
    stepPage(
      "Open a shared record",
      opts.token
        ? "She showed you her QR code. Nothing of hers shows until she says yes."
        : "Type the code on her phone. Nothing of hers shows until she says yes.",
      form,
      askingAs(opts.cfg),
    ),
  );
  boxes.draw();
  (opts.token ? (signed ? submit : name) : code).focus();
}

/**
 * Waiting for her answer: polls the status every 2.5 s until she says yes (then `onApproved`), says no,
 * or the request times out. Nothing of hers is shown before her yes.
 */
export function renderWaiting(
  host: HTMLElement,
  access: Access,
  opts: {
    cfg: AppConfig;
    onApproved: (s: AccessStatus) => void;
    onEnded: (code: string) => void;
    onCancel: () => void;
  },
): void {
  const until = h("p", { class: "why", role: "status" }, "Waiting for her answer…");
  const page = stepPage(
    "Waiting for her yes",
    "Her app is asking her now, in her language. She can say or tap yes or no.",
    h(
      "section",
      { class: "panel rec-wait-panel", "aria-label": "Her answer" },
      h("div", { class: "rec-wait", "aria-hidden": "true" }, h("span"), h("span"), h("span")),
      until,
      h("button", { class: "btn ghost", type: "button", onclick: opts.onCancel }, icon("x"), "Cancel"),
    ),
    askingAs(opts.cfg),
  );
  page.classList.add("rec-waiting");
  replace(host, page);
  const check = async () => {
    if (!page.isConnected) return;
    try {
      const s = await access.call<AccessStatus>("GET", "/status");
      if (!page.isConnected) return;
      if (s.status === "approved") return opts.onApproved(s);
      if (s.status !== "claimed") return opts.onEnded(`share_${s.status}`); // declined, revoked, expired
      if (s.expiresAt) {
        const time = new Date(s.expiresAt).toLocaleTimeString("en-IN", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: "Asia/Kolkata",
        });
        replace(until, "She can answer until ", h("span", { class: "mono" }, time), ".");
      }
    } catch (err) {
      if (err instanceof ApiErr && (err.status === 403 || err.status === 404)) return;
      // Offline for a moment: try again.
    }
    if (page.isConnected) setTimeout(() => void check(), STATUS_MS);
  };
  void check();
}

/** The access ended or never started: why, in words, and a way to type a new code. */
export function renderEnded(host: HTMLElement, code: string, onNewCode: () => void): void {
  const words = ENDED[code] ?? ENDED["share_not_found"]!;
  const again = h(
    "button",
    { class: "btn primary lg", type: "button", onclick: onNewCode },
    icon("qr"),
    "Type a new code",
  );
  const page = stepPage(words.title, words.text, null, null);
  page.append(h("p", { class: "rec-again" }, again));
  page.setAttribute("role", "alert");
  replace(host, page);
  again.focus({ preventScroll: true });
}
