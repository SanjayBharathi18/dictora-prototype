import { h, icon, replace } from "../lib/dom.ts";
import {
  ME,
  STATUS_LABEL,
  patientOf,
  pharmacyOf,
  visitOf,
  visitsOf,
  PHARMACIES,
  type OrderStatus,
  type Visit,
} from "./data.ts";
import { orders, placeOrder } from "./store.ts";
import {
  button,
  crumbs,
  detailPanel,
  empty,
  fmtClock,
  fmtDay,
  link,
  pageHead,
  rxTable,
  summaryPanel,
  tabs,
  verifiedNote,
} from "./ui.ts";

/**
 * Patient flow. Everything here is the signed-in patient's own: home → my records (session history)
 * → one visit (summary, details, prescription) → pharmacies near me that have the medicines →
 * send the order → follow it. The patient never sees another patient or the doctor's tools.
 */

export const patientNav = [
  { href: "#/patient", label: "Home", match: (r: string) => r === "patient" },
  {
    href: "#/patient/records",
    label: "My records",
    match: (r: string) => r.startsWith("patient/records") || r.startsWith("patient/visit"),
  },
  {
    href: "#/patient/orders",
    label: "My orders",
    match: (r: string) => r.startsWith("patient/order") || r.startsWith("patient/nearby"),
  },
];

const me = () => patientOf(ME);
const first = () => me().name.split(" ")[0]!;

export function home(): HTMLElement {
  const latest = visitsOf(ME)[0];
  const open = orders().filter(
    (o) => visitOf(o.visitId)?.patientId === ME && o.status !== "collected" && o.status !== "declined",
  );
  return h(
    "div",
    { class: "stack" },
    pageHead(`Hello, ${first()}`, "Your health record, in one place"),
    latest
      ? h(
          "section",
          { class: "card stack" },
          h("p", { class: "eyebrow" }, `Latest visit · ${fmtDay(latest.date)}`),
          h("h2", {}, latest.complaint),
          h("p", { class: "muted" }, latest.summary),
          h(
            "div",
            { class: "row" },
            link(`#/patient/visit/${latest.id}`, "Open this visit", "file", "btn primary"),
            link(`#/patient/nearby/${latest.id}`, "Find my medicines nearby", "mapPin"),
          ),
        )
      : empty("No visits yet."),
    open.length
      ? h(
          "section",
          { class: "card stack" },
          h("p", { class: "eyebrow" }, "Your open order"),
          open.map((o) =>
            h(
              "p",
              {},
              h("strong", {}, pharmacyOf(o.pharmacyId).name),
              " · ",
              h("span", { class: "chip" }, STATUS_LABEL[o.status]),
              " ",
              link(`#/patient/order/${o.id}`, "Follow", undefined, "btn sm"),
            ),
          ),
        )
      : null,
    h(
      "div",
      { class: "stats" },
      link("#/patient/records", "My records", "history", "card stat-link"),
      link(`#/patient/nearby/${latest?.id ?? ""}`, "Pharmacies near me", "mapPin", "card stat-link"),
      link("#/patient/orders", "My orders", "pill", "card stat-link"),
    ),
  );
}

export function records(): HTMLElement {
  const vs = visitsOf(ME);
  return h(
    "div",
    { class: "stack" },
    crumbs(["Home", "#/patient"], "My records"),
    pageHead("My records", `${vs.length} visits, newest first`),
    h(
      "div",
      { class: "card row wrap" },
      me().allergies.length
        ? h("span", { class: "chip danger" }, icon("alert"), `Allergy: ${me().allergies.join(", ")}`)
        : null,
      me().conditions.map((c) => h("span", { class: "chip info" }, c)),
    ),
    h(
      "ol",
      { class: "timeline" },
      vs.map((v) =>
        h(
          "li",
          {},
          h("span", { class: "when" }, fmtDay(v.date)),
          h(
            "a",
            { class: "card stack tl-card", href: `#/patient/visit/${v.id}` },
            h("strong", {}, v.complaint),
            h("span", { class: "muted" }, v.diagnosis),
            h("span", { class: "faint small" }, `${v.rx.length} medicines`),
          ),
        ),
      ),
    ),
  );
}

export function visit(id: string): HTMLElement {
  const v = visitOf(id);
  if (!v || v.patientId !== ME) return empty("That visit is not in your record.");
  return h(
    "div",
    { class: "stack" },
    crumbs(["Home", "#/patient"], ["My records", "#/patient/records"], fmtDay(v.date)),
    pageHead(
      v.complaint,
      fmtDay(v.date),
      link(`#/patient/nearby/${v.id}`, "Find medicines nearby", "mapPin", "btn primary"),
    ),
    tabs(
      [
        { id: "summary", label: "Summary" },
        { id: "details", label: "Details" },
        { id: "rx", label: "Prescription" },
      ],
      "summary",
      (t) => (t === "summary" ? summaryPanel(v) : t === "details" ? detailPanel(v) : rxTable(v.rx)),
    ),
    verifiedNote(),
  );
}

const hasAll = (v: Visit, has: string[]) => v.rx.every((m) => has.includes(m.id));

export function nearby(visitId: string): HTMLElement {
  const v = visitOf(visitId) ?? visitsOf(ME)[0];
  if (!v) return empty("You have no prescription yet.");
  const ranked = PHARMACIES.map((p) => ({ p, got: v.rx.filter((m) => p.has.includes(m.id)).length }))
    .filter((x) => x.got > 0)
    .sort((a, b) => b.got - a.got || a.p.km - b.p.km);
  const total = (has: string[], price: Record<string, number>) =>
    v.rx.filter((m) => has.includes(m.id)).reduce((s, m) => s + (price[m.id] ?? 0), 0);
  return h(
    "div",
    { class: "stack" },
    crumbs(["Home", "#/patient"], [fmtDay(v.date), `#/patient/visit/${v.id}`], "Pharmacies near me"),
    pageHead("Pharmacies near me", "Near Jayanagar, Bengaluru · distance in a straight line · demo stock"),
    h("div", { class: "card" }, h("strong", {}, "Your medicines"), rxTable(v.rx)),
    ranked.map(({ p, got }) => {
      const all = hasAll(v, p.has);
      return h(
        "article",
        { class: "card stack" },
        h(
          "div",
          { class: "row between" },
          h("div", {}, h("strong", {}, p.name), h("div", { class: "muted small" }, `${p.area} · ${p.km} km`)),
          all
            ? h("span", { class: "chip verified" }, icon("check"), "Has all medicines")
            : h("span", { class: "chip warn" }, `${got} of ${v.rx.length} medicines`),
        ),
        h(
          "ul",
          { class: "stack" },
          v.rx.map((m) =>
            h(
              "li",
              { class: "row between" },
              h("span", {}, `${m.name} ${m.strength}`),
              p.has.includes(m.id)
                ? h("span", { class: "small" }, `₹${p.price[m.id]} · in stock`)
                : h("span", { class: "chip danger" }, "Not available"),
            ),
          ),
        ),
        h(
          "div",
          { class: "row between" },
          h("span", { class: "muted" }, `Total for what is in stock: ₹${total(p.has, p.price)}`),
          h(
            "div",
            { class: "row" },
            h("a", { class: "btn", href: `tel:${p.phone.replace(/\s/g, "")}` }, icon("message"), "Call"),
            button(
              "Send my order here",
              () => {
                const o = placeOrder(v.id, p.id);
                location.hash = `#/patient/order/${o.id}`;
              },
              "btn primary",
              "send",
            ),
          ),
        ),
      );
    }),
    h(
      "p",
      { class: "faint small" },
      "Stock is a demo. Call before you go. Dictora never swaps a medicine for another.",
    ),
  );
}

const TRACK: OrderStatus[] = ["new", "accepted", "ready", "collected"];

export function order(id: string): HTMLElement {
  const o = orders().find((x) => x.id === id);
  if (!o) return empty("That order was not found.");
  const v = visitOf(o.visitId)!;
  const p = pharmacyOf(o.pharmacyId);
  const box = h("div", { class: "stack" });
  const draw = () => {
    const cur = orders().find((x) => x.id === id) ?? o;
    const idx = TRACK.indexOf(cur.status);
    replace(
      box,
      h(
        "ol",
        { class: "stepper", "aria-label": "Order progress" },
        TRACK.map((s, i) =>
          h(
            "li",
            { class: i === idx ? "now" : i < idx ? "done" : "" },
            h("span", {}, i + 1),
            STATUS_LABEL[s],
          ),
        ),
      ),
      cur.status === "declined"
        ? h("p", { class: "chip danger" }, `Declined by the pharmacy${cur.note ? `: ${cur.note}` : ""}`)
        : null,
      cur.missing.length
        ? h(
            "p",
            { class: "chip warn" },
            icon("alert"),
            `Not available there: ${v.rx
              .filter((m) => cur.missing.includes(m.id))
              .map((m) => m.name)
              .join(", ")}. Ask your doctor before changing a medicine.`,
          )
        : null,
    );
  };
  draw();
  window.addEventListener("storage", draw);
  return h(
    "div",
    { class: "stack" },
    crumbs(["Home", "#/patient"], ["My orders", "#/patient/orders"], `Order ${o.id}`),
    pageHead(p.name, `${p.area} · sent ${fmtDay(o.placedAt)} ${fmtClock(o.placedAt)}`),
    box,
    h("div", { class: "card" }, rxTable(v.rx)),
    h(
      "p",
      { class: "muted" },
      "The pharmacy sees your first name, age, allergies and these medicines. It does not see your diagnosis.",
    ),
  );
}

export function myOrders(): HTMLElement {
  const mine = orders().filter((o) => visitOf(o.visitId)?.patientId === ME);
  return h(
    "div",
    { class: "stack" },
    crumbs(["Home", "#/patient"], "My orders"),
    pageHead("My orders", "Prescriptions you sent to a pharmacy"),
    mine.length
      ? mine.map((o) =>
          h(
            "a",
            { class: "card row between", href: `#/patient/order/${o.id}` },
            h(
              "div",
              {},
              h("strong", {}, pharmacyOf(o.pharmacyId).name),
              h(
                "div",
                { class: "muted small" },
                `${fmtDay(o.placedAt)} · ${visitOf(o.visitId)?.complaint ?? ""}`,
              ),
            ),
            h("span", { class: "chip" }, STATUS_LABEL[o.status]),
          ),
        )
      : empty("You have not sent an order yet. Open a visit and choose “Find medicines nearby”."),
  );
}
