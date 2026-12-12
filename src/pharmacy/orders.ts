import { api } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { fmtDate, fmtTime } from "../lib/format.ts";
import type { OrderStatus, PharmacyOrder } from "../../shared/schemas/orders.ts";
import { medicineLines } from "./rx-view.ts";

/**
 * Orders patients sent to a pharmacy (CH-18): New → Preparing → Ready → Done. The counter sees what filling an
 * order needs (first name, age, allergies, the medicines, who prescribed them and when) and ticks what it does not
 * have. It never offers a substitute: a missing medicine goes back to the patient, who asks the doctor.
 */
const COLUMNS: { label: string; match: (s: OrderStatus) => boolean }[] = [
  { label: "New", match: (s) => s === "new" },
  { label: "Preparing", match: (s) => s === "accepted" },
  { label: "Ready", match: (s) => s === "ready" },
  { label: "Done", match: (s) => s === "collected" || s === "declined" },
];

/**
 * A status in the counter's own words, the same as its columns. `OrderStatusLabel` is the patient's side: her
 * "Sent" is a new order here (BUG-178).
 */
const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  accepted: "Preparing",
  ready: "Ready to collect",
  collected: "Collected",
  declined: "Declined",
};

const NEXT: Partial<Record<OrderStatus, { status: Exclude<OrderStatus, "new">; label: string }>> = {
  new: { status: "accepted", label: "Accept order" },
  accepted: { status: "ready", label: "Mark ready to collect" },
  ready: { status: "collected", label: "Mark collected" },
};

/** A date or a time never breaks across lines. */
const keep = (text: string) => h("span", { class: "keep" }, text);

/** "Prescribed by Dr Vikram Shetty · 5 Dec 2026": what a counter checks before it fills an order (BUG-179). */
function prescribedLine(o: PharmacyOrder): HTMLElement | null {
  const on = o.prescribedAt ? keep(fmtDate(o.prescribedAt)) : null;
  if (o.doctorName) return h("div", {}, `Prescribed by ${o.doctorName}`, on ? [" · ", on] : null);
  return on ? h("div", {}, "Prescribed on ", on) : null;
}

export function createOrdersBoard(el: HTMLElement) {
  async function update(id: string, patch: Record<string, unknown>): Promise<void> {
    await api("POST", `/pharmacy/orders/${encodeURIComponent(id)}`, patch);
    await load();
  }

  function card(o: PharmacyOrder): HTMLElement {
    const open = o.status !== "collected" && o.status !== "declined";
    const note = h("input", {
      class: "text",
      type: "text",
      maxlength: 300,
      value: o.note,
      placeholder: "Note to the patient",
      "aria-label": "Note to the patient",
    });
    const next = NEXT[o.status];
    return h(
      "article",
      { class: `board-card order-card ${open ? "" : "done"}` },
      h(
        "header",
        {},
        h("strong", {}, `${o.patient.firstName} · ${o.patient.ageYears ?? "—"} y`),
        h("span", { class: "chip" }, STATUS_LABEL[o.status]),
      ),
      h(
        "div",
        { class: "order-meta small" },
        prescribedLine(o),
        // Every pharmacy's orders show here (BUG-134): the name says which counter she sent it to.
        h("div", { class: "muted" }, `Sent to ${o.pharmacyName} · `, keep(fmtTime(o.createdAt))),
      ),
      o.patient.allergies.length
        ? h(
            "span",
            { class: "chip danger" },
            icon("alert"),
            `Allergies: ${o.patient.allergies.join(", ").toUpperCase()}`,
          )
        : null,
      h(
        "ol",
        { class: "rx-lines" },
        o.rx.map((x) =>
          h(
            "li",
            {},
            medicineLines(x),
            open
              ? h(
                  "label",
                  { class: "row small" },
                  h("input", {
                    type: "checkbox",
                    checked: o.missing.includes(x.id) ? true : null,
                    onchange: (e: Event) => {
                      const on = (e.target as HTMLInputElement).checked;
                      void update(o.id, {
                        missing: on ? [...o.missing, x.id] : o.missing.filter((m) => m !== x.id),
                      });
                    },
                  }),
                  "Not in stock",
                )
              : o.missing.includes(x.id)
                ? h("span", { class: "chip warn" }, "Was not in stock")
                : null,
          ),
        ),
      ),
      o.missing.length
        ? h(
            "p",
            { class: "small" },
            icon("alert"),
            " Tell the patient what is missing. Do not swap a medicine: only the doctor can change it.",
          )
        : null,
      open ? note : o.note ? h("p", { class: "muted small" }, o.note) : null,
      open
        ? h(
            "div",
            { class: "row" },
            next
              ? h(
                  "button",
                  {
                    class: "btn primary sm",
                    type: "button",
                    onclick: () => void update(o.id, { status: next.status, note: note.value }),
                  },
                  next.label,
                )
              : null,
            o.status === "new" || o.status === "accepted"
              ? h(
                  "button",
                  {
                    class: "btn sm",
                    type: "button",
                    onclick: () => void update(o.id, { status: "declined", note: note.value }),
                  },
                  "Decline",
                )
              : null,
          )
        : null,
    );
  }

  async function load(): Promise<void> {
    const { orders } = await api<{ orders: PharmacyOrder[] }>("GET", "/pharmacy/orders");
    replace(
      el,
      h(
        "div",
        { class: "columns" },
        COLUMNS.map((c) => {
          const rows = orders.filter((o) => c.match(o.status));
          return h(
            "section",
            { "aria-label": c.label },
            h("h3", {}, c.label, " ", h("span", { class: "chip" }, rows.length)),
            rows.length ? rows.map(card) : h("p", { class: "empty" }, "Nothing here."),
          );
        }),
      ),
    );
  }
  return { load };
}
