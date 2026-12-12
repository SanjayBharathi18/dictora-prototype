import { h, icon, replace } from "../lib/dom.ts";
import { MY_PHARMACY, STATUS_LABEL, patientOf, pharmacyOf, visitOf, type Order } from "./data.ts";
import { orders, setStatus, updateOrder } from "./store.ts";
import { button, crumbs, empty, fmtClock, fmtDay, link, pageHead, rxTable, stat } from "./ui.ts";

/**
 * Pharmacy flow. Orders board (new / preparing / ready / done) → one order (check stock, accept, mark
 * ready, mark collected) → stock list. The pharmacy sees only what filling an order needs: first name,
 * age, allergies and the medicines. Never the diagnosis, history or other visits.
 */

export const pharmacyNav = [
  {
    href: "#/pharmacy",
    label: "Orders",
    match: (r: string) => r === "pharmacy" || r.startsWith("pharmacy/order"),
  },
  { href: "#/pharmacy/stock", label: "Stock", match: (r: string) => r === "pharmacy/stock" },
];

const mine = (): Order[] => orders().filter((o) => o.pharmacyId === MY_PHARMACY);

const COLUMNS: { id: string; label: string; match: (o: Order) => boolean }[] = [
  { id: "new", label: "New", match: (o) => o.status === "new" },
  { id: "accepted", label: "Preparing", match: (o) => o.status === "accepted" },
  { id: "ready", label: "Ready", match: (o) => o.status === "ready" },
  { id: "done", label: "Done", match: (o) => o.status === "collected" || o.status === "declined" },
];

export function board(): HTMLElement {
  const list = mine();
  return h(
    "div",
    { class: "stack" },
    pageHead(
      pharmacyOf(MY_PHARMACY).name,
      `${pharmacyOf(MY_PHARMACY).area} · orders from patients, newest first`,
    ),
    h(
      "div",
      { class: "stats" },
      COLUMNS.slice(0, 3).map((c) => stat(list.filter(c.match).length, c.label)),
    ),
    h(
      "div",
      { class: "columns" },
      COLUMNS.map((c) => {
        const rows = list.filter(c.match);
        return h(
          "section",
          { class: "col", "aria-label": c.label },
          h("h2", {}, c.label, " ", h("span", { class: "chip" }, rows.length)),
          rows.length ? rows.map(card) : empty("Nothing here."),
        );
      }),
    ),
  );
}

function card(o: Order): HTMLElement {
  const v = visitOf(o.visitId)!;
  const p = patientOf(v.patientId);
  return h(
    "a",
    { class: "board-card", href: `#/pharmacy/order/${o.id}` },
    h(
      "header",
      {},
      h("span", { class: "token" }, o.id.slice(2)),
      h(
        "div",
        {},
        h("strong", {}, p.name.split(" ")[0]),
        h("div", { class: "muted small" }, `${p.age} · ${p.sex} · ${fmtClock(o.placedAt)}`),
      ),
    ),
    p.allergies.length ? h("span", { class: "chip danger" }, `Allergy: ${p.allergies.join(", ")}`) : null,
    h("p", { class: "muted small" }, `${v.rx.length} medicines`),
  );
}

export function order(id: string): HTMLElement {
  const o = orders().find((x) => x.id === id);
  if (!o) return empty("That order was not found.");
  const v = visitOf(o.visitId)!;
  const p = patientOf(v.patientId);
  const root = h("div", { class: "stack" });
  const draw = () => {
    const cur = orders().find((x) => x.id === id)!;
    const missing = new Set(cur.missing);
    const act = (label: string, status: Order["status"], cls = "btn primary lg") =>
      button(
        label,
        () => {
          setStatus(cur.id, status);
          draw();
        },
        cls,
      );
    const actions =
      cur.status === "new"
        ? [
            act("Accept order", "accepted"),
            button(
              "Decline",
              () => {
                const why = window.prompt("Why? The patient will see this.");
                if (why !== null) {
                  updateOrder(cur.id, { status: "declined", note: why });
                  draw();
                }
              },
              "btn",
            ),
          ]
        : cur.status === "accepted"
          ? [act("Mark ready to collect", "ready")]
          : cur.status === "ready"
            ? [act("Mark collected", "collected")]
            : [];
    replace(
      root,
      crumbs(["Orders", "#/pharmacy"], `Order ${cur.id}`),
      pageHead(
        `${p.name.split(" ")[0]} · ${p.age} · ${p.sex}`,
        `Sent ${fmtDay(cur.placedAt)} ${fmtClock(cur.placedAt)} · ${STATUS_LABEL[cur.status]}`,
      ),
      p.allergies.length
        ? h(
            "p",
            { class: "chip danger" },
            icon("alert"),
            `Allergy: ${p.allergies.join(", ")}. Check before dispensing.`,
          )
        : null,
      h(
        "div",
        { class: "card stack" },
        h("strong", {}, "Prescription"),
        rxTable(v.rx, (m) =>
          cur.status === "collected" || cur.status === "declined"
            ? null
            : h(
                "label",
                { class: "row" },
                h("input", {
                  type: "checkbox",
                  checked: missing.has(m.id) ? true : null,
                  onchange: (e: Event) => {
                    const on = (e.target as HTMLInputElement).checked;
                    updateOrder(cur.id, {
                      missing: on ? [...cur.missing, m.id] : cur.missing.filter((x) => x !== m.id),
                    });
                    draw();
                  },
                }),
                "Not in stock",
              ),
        ),
      ),
      cur.missing.length
        ? h(
            "p",
            { class: "chip warn" },
            icon("alert"),
            "Tell the patient what is missing. Do not swap a medicine: only the doctor can change it.",
          )
        : null,
      h("div", { class: "row" }, actions),
      h(
        "p",
        { class: "faint small" },
        "You see only what is needed to fill this order. The diagnosis stays with the doctor and the patient.",
      ),
    );
  };
  draw();
  return root;
}

export function stock(): HTMLElement {
  const me = pharmacyOf(MY_PHARMACY);
  const all = new Map<string, string>();
  for (const o of mine())
    for (const m of visitOf(o.visitId)?.rx ?? []) all.set(m.id, `${m.name} ${m.strength}`);
  for (const id of me.has) if (!all.has(id)) all.set(id, id.replace("m-", ""));
  return h(
    "div",
    { class: "stack" },
    crumbs(["Orders", "#/pharmacy"], "Stock"),
    pageHead("Stock", "Medicines this counter has today (demo)"),
    h(
      "div",
      { class: "card table-wrap" },
      h(
        "table",
        { class: "data" },
        h(
          "thead",
          {},
          h("tr", {}, h("th", { scope: "col" }, "Medicine"), h("th", { scope: "col" }, "Status")),
        ),
        h(
          "tbody",
          {},
          [...all].map(([id, name]) =>
            h(
              "tr",
              {},
              h("td", {}, name),
              h(
                "td",
                {},
                me.has.includes(id)
                  ? h("span", { class: "chip verified" }, "In stock")
                  : h("span", { class: "chip danger" }, "Out"),
              ),
            ),
          ),
        ),
      ),
    ),
    link("#/pharmacy", "Back to orders", "left"),
  );
}
