import { api, ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import type { AccessStatus, ClaimResult } from "../../shared/schemas/record.ts";
import type { Access } from "./access.ts";

/** The waiting page checks for her answer this often (her yes reaches the doctor within 3 s). */
const STATUS_MS = 2500;

/** A failed claim, in words (R1.2, R1.7). */
export function claimError(err: unknown): string {
  if (!(err instanceof ApiErr)) return "Something went wrong. Try again.";
  switch (err.code) {
    case "code_invalid": {
      const left = Number(err.data["triesLeft"] ?? 0);
      return left > 0
        ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.`
        : "That code is not right, and no tries are left. Wait 15 minutes.";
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
    case "offline":
    case "timeout":
      return `${err.message} ${err.hint}`;
    default:
      return `${err.message} ${err.hint}`;
  }
}

/**
 * The claim (R1.2): the code she reads out, or her QR (`?t=`). A signed-in Dictora doctor claims as themself;
 * anyone else types a name and hospital, which she hears before she answers (B4). Claiming only asks her.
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
    maxlength: 9,
    placeholder: "482 913",
    required: true,
  });
  const name = h("input", { id: "guest-name", name: "name", autocomplete: "name", maxlength: 80 });
  const hospital = h("input", {
    id: "guest-hospital",
    name: "hospital",
    autocomplete: "organization",
    maxlength: 120,
  });
  const error = h("p", { class: "error-text", role: "alert" }, opts.error ?? "");
  const submit = h("button", { class: "btn primary lg", type: "submit" }, icon("shield"), "Ask her to share");
  const form = h(
    "form",
    { class: "card stack", novalidate: true },
    h("h2", {}, icon("qr"), opts.token ? " Open the record she shared" : " Type her code"),
    opts.token
      ? h("p", {}, "You opened the QR code she showed you.")
      : h("label", { class: "field", for: "share-code" }, "The 6-digit code on her phone", code),
    signed
      ? h(
          "p",
          {},
          icon("stethoscope"),
          " Signed in as ",
          h("strong", {}, signed.name),
          ` · ${signed.hospitalName}. She will hear your name and hospital.`,
        )
      : h(
          "div",
          { class: "form-grid" },
          h("label", { class: "field", for: "guest-name" }, "Your name", name),
          h("label", { class: "field", for: "guest-hospital" }, "Your hospital or clinic", hospital),
          h(
            "p",
            { class: "small muted" },
            "Not signed in to Dictora: she will hear the name and hospital you type, marked as not checked. Dictora doctors: use Demo sign-in at the top first.",
          ),
        ),
    error,
    h(
      "div",
      { class: "row" },
      submit,
      opts.token && opts.onUseCode
        ? h(
            "button",
            { class: "btn ghost", type: "button", onclick: opts.onUseCode },
            "Type her code instead",
          )
        : null,
    ),
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    error.textContent = "";
    const body: Record<string, unknown> = opts.token ? { token: opts.token } : { code: code.value.trim() };
    if (!opts.token && !code.value.trim()) {
      error.textContent = "Type the 6-digit code from her phone.";
      code.focus();
      return;
    }
    if (!signed) body["guest"] = { name: name.value.trim(), hospital: hospital.value.trim() };
    submit.disabled = true;
    void api<ClaimResult>("POST", "/record-access/claim", body)
      .then(opts.onClaimed)
      .catch((err: unknown) => {
        error.textContent = claimError(err);
        (opts.token ? name : code).focus();
      })
      .finally(() => (submit.disabled = false));
  });
  replace(
    host,
    h("h1", {}, icon("share"), " Shared record"),
    h(
      "p",
      { class: "muted" },
      "A patient shares her record from her Dictora app with a QR code or a 6-digit code. You see it once she says yes, for 24 hours. Every view is shown to her.",
    ),
    form,
  );
  (opts.token ? (signed ? submit : name) : code).focus();
}

/**
 * Waiting for her answer (R1.3): polls the status every 2.5 s until she says yes (then `onApproved`), says no,
 * or the request times out. Nothing of hers is shown before her yes.
 */
export function renderWaiting(
  host: HTMLElement,
  access: Access,
  opts: {
    onApproved: (s: AccessStatus) => void;
    onEnded: (code: string) => void;
    onCancel: () => void;
  },
): void {
  const status = h("p", { role: "status" }, icon("loader"), " Waiting for her approval…");
  const until = h("p", { class: "small muted" });
  replace(
    host,
    h("h1", {}, icon("share"), " Shared record"),
    h(
      "section",
      { class: "card stack" },
      h("h2", {}, "Waiting for approval"),
      status,
      h("p", {}, "Her app is asking her now, in her language. She can say or tap yes or no."),
      until,
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "btn ghost", type: "button", onclick: opts.onCancel },
          icon("x"),
          "Cancel and type another code",
        ),
      ),
    ),
  );
  const check = async () => {
    if (!status.isConnected) return;
    try {
      const s = await access.call<AccessStatus>("GET", "/status");
      if (s.status === "approved") return opts.onApproved(s);
      if (s.expiresAt)
        until.textContent = `She can answer until ${new Date(s.expiresAt).toLocaleTimeString("en-IN", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: "Asia/Kolkata",
        })}.`;
      if (s.status !== "claimed") return opts.onEnded(`share_${s.status}`); // declined, revoked, expired
    } catch (err) {
      if (err instanceof ApiErr && (err.status === 403 || err.status === 404)) return;
      // Offline for a moment: try again.
    }
    if (status.isConnected) setTimeout(() => void check(), STATUS_MS);
  };
  void check();
}
