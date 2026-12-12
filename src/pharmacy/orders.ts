import { api } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { fmtTime } from "../lib/format.ts";
import { durationLabel, formAbbrev, rxDisplayName, timingLabel } from "../../shared/clinical/readback.ts";
import { OrderStatusLabel, type OrderStatus, type PharmacyOrder } from "../../shared/schemas/orders.ts";

/**
 * Orders patients sent to a pharmacy (CH-18): New → Preparing → Ready → Done. The counter sees what filling an
 * order needs (first name, age, allergies, the medicines) and ticks what it does not have. It never offers a
 * substitute: a missing medicine goes back to the patient, who asks the doctor.
 */
const COLUMNS: { label: string; match: (s: OrderStatus) => boolean }[] = [
  { label: "New", match: (s) => s === "new" },
  { label: "Preparing", match: (s) => s === "accepted" },
  { label: "Ready", match: (s) => s === "ready" },
  { label: "Done", match: (s) => s === "collected" || s === "declined" },
];

const NEXT: Partial<Record<OrderStatus, { status: Exclude<OrderStatus, "new">; label: string }>> = {
  new: { status: "accepted", label: "Accept order" },
  accepted: { status: "ready", label: "Mark ready to collect" },
  ready: { status: "collected", label: "Mark collected" },
};

export function createOrdersBoard(el: HTMLElement) {
  async function update(id: string, patch: Record<string, unknown>): Promise<void> {
    await api("POST", `/pharmacy/orders/${encodeURIComponent(id)}`, patch);
    await load();
  }

  function card(o: PharmacyOrder): HTMLElement {
    const open = o.status !== "collected" && o.status !== "declined";
    const note = h("input", {
      type: "text",
      maxlength: 300,
      value: o.note,
      placeholder: "Note to the patient (optional)",
      "aria-label": "Note to the patient",
    });
    const next = NEXT[o.status];
    return h(
      "article",
      { class: `board-card ${open ? "" : "done"}` },
      h(
        "header",
        {},
        h(
          "div",
          {},
          h("strong", {}, `${o.patient.firstName} · ${o.patient.ageYears ?? "—"} y`),
          h("div", { class: "muted small" }, `${o.pharmacyName} · ${fmtTime(o.createdAt)}`),
        ),
        h("span", { class: "chip" }, OrderStatusLabel[o.status]),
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
            h("strong", {}, `${formAbbrev(x.form)} ${rxDisplayName(x)} ${x.strength ?? ""}`),
            h(
              "div",
              { class: "muted small" },
              [x.dose, x.pattern ?? x.frequency, timingLabel(x.timing), durationLabel(x)]
                .filter((p) => p && p !== "—")
                .join(" · "),
            ),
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
