import { api, ApiErr } from "../lib/api.ts";
import { h, icon, replace, type IconName } from "../lib/dom.ts";
import { fmtDate } from "../lib/format.ts";
import { toast } from "../lib/toast.ts";
import type { OrderStatus, PharmacyOrder } from "../../shared/schemas/orders.ts";
import type { RxItem } from "../../shared/schemas/note.ts";
import { rxTable } from "./rx-view.ts";

/** A collected or rejected order is closed: it takes no step and goes to Done. */
export const isClosed = (s: OrderStatus) => s === "collected" || s === "declined";

/**
 * A status in the counter's words. `OrderStatusLabel` is the patient's side: her "Sent" is "New" here, and
 * the order the counter rejects reads "Declined" in her app.
 */
const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  accepted: "Preparing",
  ready: "Ready to collect",
  collected: "Collected",
  declined: "Rejected",
};

type Step = "accepted" | "ready" | "collected" | "declined";

const STEP: Record<Exclude<Step, "declined">, { label: string; icon: IconName }> = {
  accepted: { label: "Accept", icon: "check" },
  ready: { label: "Mark ready", icon: "checkCircle" },
  collected: { label: "Mark collected", icon: "handshake" },
};

const DONE: Record<Step, (name: string) => string> = {
  accepted: (n) => `Accepted. ${n}'s order is in Preparing.`,
  ready: (n) => `${n}'s order is ready to collect.`,
  collected: (n) => `${n}'s order is collected.`,
  declined: (n) => `Rejected ${n}'s order.`,
};

/** Orders whose medicines are being ticked as not in stock; notes typed but not saved yet; notes just saved. */
const marking = new Set<string>();
const drafts = new Map<string, string>();
const saved = new Set<string>();
const noteOf = (o: PharmacyOrder) => drafts.get(o.id) ?? o.note;

const failure = (err: unknown) =>
  err instanceof ApiErr ? `${err.message} ${err.hint}`.trim() : "Something went wrong. Try again.";

/** "09:05": the time an order was sent, on the 24-hour clock in India, as a ticket. */
const CLOCK = new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Kolkata",
});
const clock = (o: PharmacyOrder) => CLOCK.format(new Date(o.createdAt));
const isToday = (iso: string) => fmtDate(iso) === fmtDate(new Date().toISOString());

const ticket = (o: PharmacyOrder) =>
  h("span", { class: "token" }, h("small", {}, "SENT"), h("b", {}, clock(o)));

/** "72 y, woman, 3 medicines", and the day it was sent when that was not today. */
function facts(o: PharmacyOrder): string {
  const n = o.rx.length;
  return [
    o.patient.ageYears != null ? `${o.patient.ageYears} y` : null,
    o.patient.sex === "F" ? "woman" : o.patient.sex === "M" ? "man" : null,
    `${n} ${n === 1 ? "medicine" : "medicines"}`,
    isToday(o.createdAt) ? null : `sent ${fmtDate(o.createdAt)}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** One badge at most: the closed status, else how many medicines are not in stock. */
function state(o: PharmacyOrder): HTMLElement {
  if (isClosed(o.status))
    return h(
      "span",
      { class: `badge ${o.status === "collected" ? "live" : ""}`.trim() },
      STATUS_LABEL[o.status],
    );
  return o.missing.length
    ? h("span", { class: "badge scripted" }, icon("alert"), `${o.missing.length} not in stock`)
    : h("span", { class: "ostate" });
}

/** "Sent to Shriniwas Medicals at 08:41. Prescribed by Dr Ananya Rao on 14 Oct 2026." */
function info(o: PharmacyOrder): HTMLElement {
  const prescribed = o.doctorName
    ? `Prescribed by ${o.doctorName}${o.prescribedAt ? ` on ${fmtDate(o.prescribedAt)}` : ""}.`
    : o.prescribedAt
      ? `Prescribed on ${fmtDate(o.prescribedAt)}.`
      : null;
  return h(
    "p",
    { class: "oinfo" },
    icon("store"),
    h(
      "span",
      {},
      `Sent to ${o.pharmacyName} `,
      isToday(o.createdAt) ? "" : `on ${fmtDate(o.createdAt)} `,
      "at ",
      h("span", { class: "mono" }, clock(o)),
      ".",
      prescribed ? ` ${prescribed}` : null,
    ),
  );
}

/** Asks before an order is rejected (it cannot be undone), with an optional note to the patient. */
function confirmReject(o: PharmacyOrder, note: string): Promise<string | null> {
  return new Promise((resolve) => {
    const input = h("input", {
      type: "text",
      id: "reject-note",
      maxlength: 300,
      value: note,
      autocomplete: "off",
    });
    const dialog = h(
      "dialog",
      { class: "decline", "aria-labelledby": "reject-title" },
      h(
        "form",
        { method: "dialog" },
        h("h2", { id: "reject-title" }, `Reject ${o.patient.firstName}'s order?`),
        h("p", { class: "muted" }, "The patient sees that the pharmacy declined it. This can't be undone."),
        h("label", { class: "field", for: "reject-note" }, "Note to the patient (optional)", input),
        h(
          "div",
          { class: "row end" },
          h("button", { class: "btn ghost", value: "keep", autofocus: true }, "Keep order"),
          h("button", { class: "btn danger", value: "reject" }, "Reject order"),
        ),
      ),
    );
    dialog.addEventListener("close", () => {
      resolve(dialog.returnValue === "reject" ? input.value.trim() : null);
      setTimeout(() => dialog.remove(), 500);
    });
    document.body.append(dialog);
    dialog.returnValue = "";
    dialog.showModal();
  });
}

/** What a tile asks of the board. */
export type TileCtx = {
  /** Loads the orders again: `animate` glides the tiles to their new lists; `close` closes the open order first. */
  reload: (opts?: { animate?: boolean; force?: boolean; close?: boolean }) => Promise<void>;
  /** Opens the order below its row, or closes it when it is the open one. */
  toggle: (id: string) => void;
};

export type OrderTile = {
  el: HTMLLIElement;
  /** Draws the order again where what it shows changed, opened or closed. */
  update: (o: PharmacyOrder, open: boolean) => void;
  /** Puts the keyboard on the order's row. */
  focus: () => void;
};

/**
 * An order a patient sent to a pharmacy, as one tile of the board. Its row says when it was sent, who sent it,
 * how many medicines and to which pharmacy, and carries a PDF button: the doctor's A5 prescription on the print page,
 * to print or save as PDF. Opened, the order shows right below the row: where it was sent and who prescribed it, the
 * medicines as a table, a note to the patient, and the order's steps (Accept, Mark ready, Mark collected, Reject, Mark
 * not in stock). It never offers a substitute: a missing medicine goes back to the patient, who asks the doctor. The
 * same element serves every draw, so the edges fade between rest, hover and open instead of jumping, and focus stays
 * put.
 */
export function createOrderTile(ctx: TileCtx, first: PharmacyOrder): OrderTile {
  let o = first;
  let open = false;
  let headSig = "";
  let bodySig = "";
  const rowId = `row-${o.id}`;
  const head = h("div", { class: "ohead" });
  const body = h("div", { class: "obody" });
  const detail = h(
    "div",
    { class: "odetail", id: `order-${o.id}`, role: "region", "aria-labelledby": rowId },
    h("div", { class: "oclip" }, body),
  );
  detail.inert = true;
  const el = h(
    "li",
    { class: "otile", "data-id": o.id, style: `view-transition-name: o-${o.id}` },
    head,
    detail,
  );
  const toggleButton = () => head.querySelector<HTMLButtonElement>("button.qrow");

  async function update(patch: Record<string, unknown>): Promise<PharmacyOrder | null> {
    try {
      return await api<PharmacyOrder>("POST", `/pharmacy/orders/${encodeURIComponent(o.id)}`, patch);
    } catch (err) {
      toast(failure(err), { tone: "danger" });
      bodySig = ""; // the step's button comes back, no longer busy
      await ctx.reload({ force: true }).catch(() => draw(o, open));
      return null;
    }
  }

  /**
   * A step: the button turns, the order moves on, a toast says so and the tile glides to its new list. The button is
   * aria-disabled, not disabled, so the keyboard stays on it until the order is drawn again.
   */
  async function step(status: Step, btn: HTMLButtonElement | null, note = noteOf(o)): Promise<void> {
    if (btn) {
      if (btn.getAttribute("aria-busy") === "true") return;
      btn.setAttribute("aria-disabled", "true");
      btn.setAttribute("aria-busy", "true");
      const spinner = icon("loader");
      spinner.classList.add("spin");
      btn.querySelector(".icon")?.replaceWith(spinner);
    }
    if (!(await update({ status, note }))) return;
    drafts.delete(o.id);
    marking.delete(o.id);
    saved.delete(o.id);
    toast(DONE[status](o.patient.firstName));
    await ctx.reload({ animate: true, close: isClosed(status) });
  }

  async function setMissing(x: RxItem, on: boolean): Promise<void> {
    const missing = on ? [...o.missing, x.id] : o.missing.filter((m) => m !== x.id);
    if (await update({ missing })) await ctx.reload({ force: true });
  }

  function drawHead(): void {
    replace(
      head,
      h(
        "button",
        {
          type: "button",
          class: "qrow",
          id: rowId,
          "aria-expanded": String(open),
          "aria-controls": detail.id,
          onclick: () => ctx.toggle(o.id),
        },
        ticket(o),
        h(
          "span",
          { class: "q-who" },
          h("span", { class: "nm" }, o.patient.firstName),
          h("span", { class: "facts" }, facts(o)),
        ),
        state(o),
        h("span", { class: "wait" }, o.pharmacyName),
        h("span", { class: "chev", "aria-hidden": "true" }, icon("expand")),
      ),
      // The doctor's A5 prescription on the print page (docs/product.md), with Print / Save as PDF, in a new
      // tab. "opener", not "noopener": only a tab with an opener gets a copy of this tab's role, so the print page's
      // back link reads "Orders" (docs/product.md). Without it the link leads to the doctor's queue. The page is ours.
      h(
        "a",
        {
          class: "btn sm outline pdf",
          href: `/print/?visit=${encodeURIComponent(o.visitId)}&doc=rx`,
          target: "_blank",
          rel: "opener",
          "aria-label": `Open the prescription PDF for ${o.patient.firstName}`,
          title: "The prescription, in a new tab, to print or save as PDF",
        },
        icon("file"),
        "PDF",
      ),
    );
  }

  function noteField(): HTMLElement {
    const status = h("span", { class: "saved", "aria-live": "polite" }, saved.has(o.id) ? "Saved" : "");
    const input = h("input", {
      type: "text",
      id: `note-${o.id}`,
      maxlength: 300,
      value: noteOf(o),
      autocomplete: "off",
    });
    input.addEventListener("input", () => {
      drafts.set(o.id, input.value);
      saved.delete(o.id);
      status.textContent = "";
    });
    // Saved in place: drawing the order again here could swallow a click on a step that blurred the box.
    input.addEventListener("change", async () => {
      if (input.value.trim() === o.note) return;
      const next = await update({ note: input.value });
      if (!next) return;
      drafts.delete(o.id);
      saved.add(o.id);
      o.note = next.note;
      status.textContent = "Saved";
    });
    return h(
      "div",
      { class: "onote" },
      h(
        "div",
        { class: "onote-head" },
        h("label", { for: input.id }, "Note to the patient (optional)"),
        status,
      ),
      input,
    );
  }

  /** The steps for the order's status, in the counter's order. Reject asks first. */
  function actions(picking: boolean): HTMLElement {
    const main = (s: Exclude<Step, "declined">) =>
      h(
        "button",
        {
          type: "button",
          class: "btn primary",
          onclick: (e: Event) => void step(s, e.currentTarget as HTMLButtonElement),
        },
        icon(STEP[s].icon),
        STEP[s].label,
      );
    const reject = h(
      "button",
      {
        type: "button",
        class: "btn danger",
        onclick: async () => {
          const note = await confirmReject(o, noteOf(o));
          if (note !== null) await step("declined", null, note);
        },
      },
      icon("ban"),
      "Reject",
    );
    const notInStock = h(
      "button",
      {
        type: "button",
        class: "btn",
        id: `stock-${o.id}`,
        "aria-pressed": String(picking),
        onclick: () => {
          if (picking) marking.delete(o.id);
          else marking.add(o.id);
          draw(o, open);
        },
      },
      icon(picking ? "check" : "alert"),
      picking ? "Done marking" : "Mark not in stock",
    );
    const steps =
      o.status === "new"
        ? [main("accepted"), reject, notInStock]
        : o.status === "accepted"
          ? [main("ready"), notInStock, reject]
          : o.status === "ready"
            ? [main("collected")]
            : [];
    return h("div", { class: "oactions" }, ...steps);
  }

  function drawBody(): void {
    const live = !isClosed(o.status);
    const picking = live && marking.has(o.id);
    replace(
      body,
      info(o),
      rxTable(o.rx, {
        name: o.patient.firstName,
        missing: o.missing,
        open: live,
        picking,
        onPick: (x, on) => void setMissing(x, on),
      }),
      live && o.missing.length
        ? h(
            "p",
            { class: "warn-line" },
            icon("alert"),
            "Tell the patient what is missing. Only the doctor can change a medicine.",
          )
        : null,
      live
        ? h("div", { class: "ofoot" }, noteField(), actions(picking))
        : noteOf(o)
          ? h("p", { class: "t-note" }, icon("message"), h("span", {}, `Note to the patient: ${noteOf(o)}`))
          : null,
    );
  }

  function setOpen(next: boolean): void {
    if (next === open) return;
    open = next;
    const toggle = toggleButton();
    // The keyboard leaves the order before it folds away, back to its row.
    if (!next && detail.contains(document.activeElement)) toggle?.focus({ preventScroll: true });
    el.classList.toggle("open", next);
    toggle?.setAttribute("aria-expanded", String(next));
    detail.inert = !next;
  }

  function draw(next: PharmacyOrder, isOpen: boolean): void {
    o = next;
    const hs = JSON.stringify([
      o.status,
      o.patient,
      o.rx.length,
      o.missing.length,
      o.pharmacyName,
      o.createdAt,
    ]);
    if (hs !== headSig) {
      headSig = hs;
      drawHead();
    }
    const bs = JSON.stringify([o, marking.has(o.id), saved.has(o.id)]);
    if (bs !== bodySig) {
      // A closed order keeps what it showed while it folds away, and is drawn again when it opens.
      bodySig = isOpen ? bs : "";
      if (isOpen) drawBody();
    }
    setOpen(isOpen);
  }

  return { el, update: draw, focus: () => toggleButton()?.focus({ preventScroll: true }) };
}
