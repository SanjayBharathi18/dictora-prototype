import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/record.css";
import { initShell } from "../lib/shell.ts";
import { api, ApiErr } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { $, h, icon, param, replace } from "../lib/dom.ts";
import type { AccessStatus, ClaimResult } from "../../shared/schemas/record.ts";
import { createAccess, forgetToken, takeToken } from "./access.ts";
import { claimError, renderClaim, renderEnded, renderWaiting } from "./claim.ts";
import { renderRecord } from "./record-view.ts";
import { createSourceDialog } from "./source.ts";

// The doctor's view of a record a patient shares: claim by QR or code, wait for her yes, then the
// brief, the timeline, "Ask her record", and the panels.
const cfg = await boot(() => initShell("record"));
const main = $("#main");
const access = createAccess((code) => ended(code));
const open = createSourceDialog(access);

/** Any 403 from the share check replaces the page with why. */
function ended(code: string): void {
  if (code === "share_pending") return void resume();
  for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) d.close();
  access.clear();
  renderEnded(main, code, () => claimForm());
}

function claimForm(error?: string): void {
  renderClaim(main, {
    cfg,
    token: takeToken(null),
    error,
    onClaimed: claimed,
    onUseCode: () => {
      forgetToken();
      claimForm();
    },
  });
}

function claimed(r: ClaimResult): void {
  forgetToken();
  access.set(r.accessId);
  void resume();
}

function route(s: AccessStatus): void {
  if (s.status === "approved") return void renderRecord(main, access, cfg, s, open);
  if (s.status === "claimed")
    return renderWaiting(main, access, {
      cfg,
      onApproved: route,
      onEnded: ended,
      onCancel: () => {
        access.clear();
        claimForm();
      },
    });
  ended(`share_${s.status}`);
}

async function resume(): Promise<void> {
  try {
    route(await access.call<AccessStatus>("GET", "/status"));
  } catch (err) {
    if (err instanceof ApiErr && (err.status === 403 || err.code === "share_not_found")) return;
    replace(
      main,
      h(
        "section",
        { class: "rec-step", role: "alert" },
        h(
          "section",
          { class: "dgreet" },
          h("h1", {}, "Couldn't open the record"),
          h("p", {}, err instanceof ApiErr ? `${err.message} ${err.hint}` : "Try again."),
        ),
        h(
          "p",
          { class: "rec-again" },
          h(
            "button",
            { class: "btn primary lg", type: "button", onclick: () => void resume() },
            icon("reset"),
            "Try again",
          ),
        ),
      ),
    );
  }
}

// Her QR: a signed-in doctor claims at once; a guest types a name and hospital first. Else her code.
const token = takeToken(param("t"));
if (token && cfg.signedInDoctor) {
  replace(
    main,
    h(
      "section",
      { class: "rec-step" },
      h(
        "section",
        { class: "dgreet" },
        h("h1", {}, "Open a shared record"),
        h("p", { role: "status" }, "Opening the record she shared…"),
      ),
    ),
  );
  try {
    claimed(await api<ClaimResult>("POST", "/record-access/claim", { token }));
  } catch (err) {
    forgetToken();
    claimForm(claimError(err));
  }
} else if (token) claimForm();
else if (access.id) await resume();
else claimForm();
