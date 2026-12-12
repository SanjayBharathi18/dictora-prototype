import "../styles/boards.css";
import { initShell } from "../lib/shell.ts";
import { api, ApiErr } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { $, h, icon, param, replace } from "../lib/dom.ts";
import type { AccessStatus, ClaimResult } from "../../shared/schemas/record.ts";
import { createAccess, ENDED, forgetToken, takeToken } from "./access.ts";
import { claimError, renderClaim, renderWaiting } from "./claim.ts";
import { renderRecord } from "./record-view.ts";
import { createSourceDialog } from "./source.ts";

// The doctor's view of a record a patient shares (CH-10): claim by QR or code, wait for her yes, then the
// brief, the sources, "Ask her record", the consult or note, the timeline and the panels.
const cfg = await boot(() => initShell("record"));
const main = $("#main");
const access = createAccess((code) => ended(code));
const open = createSourceDialog(access);

/** Any 403 from the share check replaces the page with why (R1.5). */
function ended(code: string): void {
  if (code === "share_pending") return void resume();
  for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) d.close();
  const words = ENDED[code] ?? ENDED["share_not_found"]!;
  access.clear();
  replace(
    main,
    h("h1", {}, icon("share"), " Shared record"),
    h(
      "section",
      { class: "card stack", role: "alert" },
      h("h2", {}, words.title),
      h("p", {}, words.text),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "btn primary", type: "button", onclick: () => claimForm() },
          icon("qr"),
          "Type a new code",
        ),
      ),
    ),
  );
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
        "p",
        { class: "error-text", role: "alert" },
        err instanceof ApiErr ? `${err.message} ${err.hint}` : "Try again.",
      ),
      h("button", { class: "btn", type: "button", onclick: () => void resume() }, icon("reset"), "Retry"),
    );
  }
}

// Her QR: a signed-in doctor claims at once; a guest types a name and hospital first. Else her code.
const token = takeToken(param("t"));
if (token && cfg.signedInDoctor) {
  replace(
    main,
    h("p", { class: "muted", role: "status" }, icon("loader"), " Opening the record she shared…"),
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
