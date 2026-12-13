import { h, icon, replace } from "../../lib/dom.ts";
import { holdButton } from "../../lib/ui.ts";
import { blockingIssues } from "../../../shared/clinical/gates.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { plural, possessive } from "./parts.ts";
import { signedBlock, type Signer } from "./signed.ts";

const pendingRx = (s: State) => s.note.plan.rx.filter((r) => r.readBack === "pending").length;

/** Why Confirm cannot run now, or null: the read-back comes first, then every blocking flag is fixed or accepted. */
function confirmBlock(s: State): string | null {
  if (s.locked) return null;
  if (s.ui.readingId) return "Answer the read-back first.";
  const issues = blockingIssues(s.note);
  if (issues.some((b) => b.kind === "empty_note"))
    return "Nothing to confirm yet. Dictate a diagnosis, the plan or a medicine first.";
  const fix = issues.filter((b) => b.kind !== "readback_pending");
  if (fix.length === 1) return `${fix[0]!.message}. Fix it above first.`;
  if (fix.length) return `Fix the ${fix.length} items above first.`;
  const left = pendingRx(s);
  if (left) return `Read back ${left} more ${left === 1 ? "medicine" : "medicines"} first.`;
  return null;
}

// The Confirm button lives across renders: a re-render in the middle of a hold must not drop it.
let dom: {
  root: HTMLElement;
  lead: HTMLElement;
  skip: HTMLElement;
  hold: HTMLButtonElement;
  why: HTMLElement;
} | null = null;
let latest: State | null = null;

function build(hd: Handlers): NonNullable<typeof dom> {
  const why = h("p", { class: "why", id: "why-confirm", role: "status" });
  const hold = holdButton({
    id: "confirm-btn",
    label: "Hold to confirm",
    icon: "pen",
    blocked: () => (latest ? confirmBlock(latest) : null),
    onBlocked: (reason) => {
      // Said again even when the words are the same, so a screen reader hears it on every try.
      why.textContent = "";
      requestAnimationFrame(() => (why.textContent = reason));
      why.classList.remove("shake");
      void why.offsetWidth;
      why.classList.add("shake");
    },
    onConfirm: () => {
      hold.classList.add("done");
      void hd.confirm().finally(() => hold.classList.remove("done"));
    },
  });
  hold.setAttribute("aria-describedby", "why-confirm");
  hold.setAttribute("aria-keyshortcuts", "Control+Enter");
  const lead = h("span", { class: "rb-lead" });
  const skip = h("span", { class: "rb-skip" });
  const root = h(
    "div",
    { class: "confirm-box" },
    h("div", { class: "confirm-row" }, lead, hold),
    h("div", { class: "confirm-foot" }, skip, why),
  );
  return { root, lead, skip, hold, why };
}

/**
 * The foot of the Prescription step. While the read-back runs: which row, and Stop. Otherwise Read back for the rows
 * left, and Confirm (hold for --hold-ms, or Enter at once); when something blocks it, the button shakes and the
 * line under it says why, naming what to fix in the rows above. Once confirmed: the signature, the stamp, and Send.
 */
export function renderConfirm(el: HTMLElement, s: State, hd: Handlers, doctor: Signer): void {
  latest = s;
  if (s.locked) {
    if (!el.querySelector(".sign"))
      replace(
        el,
        signedBlock(s, doctor),
        h(
          "div",
          { class: "confirm-row" },
          h(
            "button",
            { class: "btn primary lg", type: "button", id: "to-send", onclick: () => hd.goto("done") },
            `Send to ${possessive(s)} phone`,
            icon("right"),
          ),
        ),
      );
    return;
  }
  const rx = s.note.plan.rx;
  const at = rx.findIndex((r) => r.id === s.ui.readingId);
  if (at >= 0) {
    replace(
      el,
      h(
        "div",
        { class: "rb-status" },
        h("p", { class: "why" }, `Reading ${at + 1} of ${rx.length}. The rest wait, dimmed.`),
        h("button", { class: "btn ghost sm", type: "button", onclick: () => hd.stopReadBack() }, "Stop"),
      ),
    );
    return;
  }
  dom ??= build(hd);
  if (dom.root.parentElement !== el) el.replaceChildren(dom.root);

  const left = pendingRx(s);
  // Skipping is rare and audited: a quiet button under Read back, not beside it.
  replace(
    dom.skip,
    left
      ? h(
          "button",
          {
            class: "btn ghost sm",
            type: "button",
            title: "Skipping is written to the audit log",
            onclick: () => hd.skipReadBack(),
          },
          "Skip read-back",
        )
      : null,
  );
  replace(
    dom.lead,
    left
      ? h(
          "button",
          { class: "btn", type: "button", id: "readback-btn", onclick: () => hd.readBack() },
          icon("volume"),
          left === rx.length && left > 1
            ? "Read back all"
            : `Read back ${left === 1 ? "" : plural(left, "medicine")}`.trim(),
        )
      : rx.length && rx.every((r) => r.readBack !== "pending")
        ? h(
            "span",
            { class: "rb-done", role: "status" },
            icon("checkCircle", { fill: true }),
            rx.some((r) => r.readBack === "skipped")
              ? "Read-back skipped. The audit log has it."
              : "All medicines read back and confirmed.",
          )
        : null,
  );
  const block = confirmBlock(s);
  const line = block ?? "Hold for about a second. Let go to cancel. Keyboard: press Enter.";
  if (dom.why.textContent !== line) dom.why.textContent = line;
  dom.hold.setAttribute("aria-disabled", block ? "true" : "false");
}
