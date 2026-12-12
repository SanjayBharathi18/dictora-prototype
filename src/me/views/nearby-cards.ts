import { createElement, Copy, Navigation, Phone, type IconNode } from "lucide";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { sendAheadText, smsLink, whatsappLink } from "../../../shared/nearby/send-ahead.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type {
  NearbyItem,
  NearbyPharmacy,
  NearbyResponse,
  PharmacyItem,
  PriceRef,
} from "../../../shared/schemas/nearby.ts";
import type { OrderStatus, PatientOrder } from "../../../shared/schemas/orders.ts";
import type { ViewCtx } from "../ctx.ts";

/** Cards shown per list before "Show more". */
const FIRST = 3;

const svg = (node: IconNode): SVGElement => {
  const el = createElement(node);
  el.classList.add("icon");
  el.setAttribute("aria-hidden", "true");
  return el;
};

const inr = (n: number) => n.toFixed(2);
const km = (n: number) => n.toFixed(1);
const ios = () =>
  /iP(?:hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

/**
 * What `#/nearby` shows of her prescription and the places (CH-14): each medicine, how to take it in her
 * language and the doctor's note as written, with its price cap; each place with its items, real prices and
 * their sources, "demo stock", Call, Directions and Send ahead (the share sheet, else WhatsApp, SMS or Copy;
 * nothing is sent by itself); and the best match as one sentence of fixed phrases. `p1` reads the view's own
 * `p1.*` keys.
 */
export function nearbyCards(ctx: ViewCtx, p1: ViewCtx["t"], data: NearbyResponse) {
  const { lang } = ctx;
  const items = new Map(data.items.map((i) => [i.id, i]));

  /** "Oct 2026" for a month, "25 Mar 2026" for a day, in her language. */
  const when = (date: string): string => {
    const m = /^(\d{4})-(\d{2})$/.exec(date);
    if (!m) return labelDate(date, lang);
    try {
      return new Intl.DateTimeFormat(lang, { month: "short", year: "numeric", timeZone: "UTC" }).format(
        new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)),
      );
    } catch {
      return date;
    }
  };

  /** Where a price comes from, as a link: "NPPA Pharma Sahi Daam (IPDMS) brand MRP · Oct 2026". */
  const priceSource = (p: PriceRef) =>
    h(
      "a",
      { class: "small faint", href: p.sourceUrl, target: "_blank", rel: "noopener" },
      `${p.source} · ${when(p.sourceDate ?? p.asOf)}`,
    );

  const priceLine = (p: PriceRef, item: NearbyItem) => {
    const kind =
      p.type === "brand_mrp"
        ? p1("price.brand", { brand: p.brand ?? "" })
        : p.type === "jan_aushadhi_mrp"
          ? p1("price.ja")
          : [
              p1("price.typical", { brand: p.brand ?? "" }),
              item.brand ? p1("price.notBrand", { brand: item.brand }) : "",
            ]
              .filter(Boolean)
              .join(" · ");
    return h(
      "div",
      { class: "small" },
      h("span", { class: "num" }, p1("price.pack", { mrp: inr(p.mrpInr), units: p.packUnits })),
      ` · ${kind}`,
      p.forStrength ? ` · ${p1("price.for", { strength: p.forStrength })}` : "",
      h("br", {}),
      priceSource(p),
    );
  };

  // --- Her prescription, with its source label (C19)
  const rxCard = () => {
    if (!data.visit) return null;
    const pick =
      data.visits.length > 1
        ? h(
            "label",
            { class: "field" },
            p1("rx.pick"),
            h(
              "select",
              {
                name: "visit",
                onchange: (e: Event) => ctx.go("nearby", { visit: (e.target as HTMLSelectElement).value }),
              },
              data.visits.map((v) =>
                h(
                  "option",
                  { value: v.id, selected: v.id === data.visit!.id },
                  [labelDate(v.date, lang), v.doctor, p1("rx.count", { n: v.rxCount })]
                    .filter(Boolean)
                    .join(" · "),
                ),
              ),
            ),
          )
        : null;
    return h(
      "section",
      { class: "card stack", "aria-labelledby": "p1-rx" },
      h("h2", { id: "p1-rx" }, icon("pill"), " ", p1("rx.title")),
      pick,
      h("p", { class: "small muted" }, data.visit.label.text),
      h(
        "ul",
        { class: "me-lines" },
        data.items.map((i) =>
          h(
            "li",
            { "data-item": i.id },
            h("strong", {}, i.name),
            // How to take it in her language; the doctor's own note as written (BUG-180). The English line
            // (asPrescribed) is only for the pharmacy's send-ahead text.
            i.howToTake ? h("p", { class: "small" }, i.howToTake) : null,
            i.doctorNote ? h("p", { class: "small muted" }, i.doctorNote) : null,
            i.ceiling
              ? h(
                  "p",
                  { class: "small" },
                  p1("rx.cap", { price: inr(i.ceiling.perUnitInr) }),
                  " · ",
                  priceSource(i.ceiling),
                )
              : null,
          ),
        ),
      ),
    );
  };

  // --- Send ahead: the share sheet, else WhatsApp, SMS or Copy (CH-14.R5.3). Nothing is sent by itself.
  const sendAhead = async (place: NearbyPharmacy, panel: HTMLElement) => {
    if (!data.prescription) return;
    const text = sendAheadText({
      ...data.prescription,
      lines: data.items.map((i) => i.asPrescribed),
      pharmacy: place.name,
    });
    const title = p1("send.title", { name: data.prescription.patientName });
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return; // she closed the sheet
      }
    }
    const preview = h("textarea", { class: "message-preview", readonly: true, rows: 9 }, text);
    const box = h("details", {}, h("summary", {}, p1("send.preview")), preview);
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast(p1("send.copied"));
      } catch {
        box.open = true;
        preview.focus();
        preview.select();
        toast(p1("send.manual"), { tone: "warn" });
      }
    };
    replace(
      panel,
      h("p", { class: "small muted" }, p1("send.note")),
      h(
        "div",
        { class: "row" },
        h(
          "a",
          { class: "btn", href: whatsappLink(text), target: "_blank", rel: "noopener" },
          icon("message"),
          p1("send.whatsapp"),
        ),
        h("a", { class: "btn", href: smsLink(text, ios()) }, icon("send"), p1("send.sms")),
        h("button", { class: "btn", type: "button", onclick: () => void copy() }, svg(Copy), p1("send.copy")),
      ),
      box,
    );
  };

  // --- One place
  const itemRow = (place: NearbyPharmacy, it: PharmacyItem) => {
    const item = items.get(it.itemId);
    if (!item) return null;
    if (it.ok)
      return h(
        "li",
        { "data-item": it.itemId },
        icon("check"),
        " ",
        h("strong", {}, item.name),
        it.price ? priceLine(it.price, item) : h("p", { class: "small muted" }, p1("price.none")),
      );
    const missing = place.missing.find((m) => m.itemId === it.itemId);
    return h(
      "li",
      { "data-item": it.itemId },
      icon("x"),
      " ",
      h("strong", {}, item.name),
      h("p", { class: "small" }, p1(`reason.${it.reason ?? "stock"}`)),
      h(
        "p",
        { class: "small muted" },
        missing?.nearest
          ? p1("missing.nearest", { name: missing.nearest.name, km: km(missing.nearest.distanceKm) })
          : p1("missing.none"),
      ),
    );
  };

  /** Her order of this prescription is with this place: where it stands, and her orders (BUG-182). */
  const orderSent = (place: NearbyPharmacy, status: OrderStatus, slot: HTMLElement) =>
    replace(
      slot,
      h("span", { class: "chip done" }, icon("check"), p1("order.sent", { name: place.name })),
      status === "new" ? null : h("span", { class: "chip info" }, p1(`orders.s.${status}`)),
      h("a", { class: "btn sm", href: "#/orders" }, p1("order.view")),
    );

  // CH-18: she sends this prescription to this pharmacy; the pharmacy sees it on its orders board. An order
  // still open there comes back as it is.
  const sendOrder = async (place: NearbyPharmacy, btn: HTMLButtonElement, slot: HTMLElement) => {
    if (!data.visit) return;
    btn.disabled = true;
    try {
      const order = await ctx.api<PatientOrder>(
        "POST",
        `/me/patients/${encodeURIComponent(ctx.patient.patientId)}/orders`,
        { visitId: data.visit.id, pharmacyId: place.id, pharmacyName: place.name },
      );
      orderSent(place, order.status, slot);
    } catch {
      btn.disabled = false;
      toast(ctx.t("me.error"), { tone: "danger" });
    }
  };

  /** The price of one pack of each item in the total; it says when that is not every medicine (BUG-183). */
  const totalText = (place: NearbyPharmacy, total: number) => {
    const n = place.has - place.unpriced;
    return n === place.of
      ? p1("total", { total: inr(total) })
      : p1("total.some", { n, of: place.of, total: inr(total) });
  };

  const placeCard = (place: NearbyPharmacy) => {
    const panel = h("div", { class: "stack" });
    const orderSlot = h("div", { class: "row" });
    // Already sent here (an open order, even from before a reload): say so instead of offering it again.
    if (place.order) orderSent(place, place.order.status, orderSlot);
    else {
      const orderBtn = h(
        "button",
        { class: "btn primary", type: "button", onclick: () => void sendOrder(place, orderBtn, orderSlot) },
        icon("send"),
        p1("order"),
      );
      orderSlot.append(orderBtn);
    }
    return h(
      "article",
      { class: "card stack", "data-id": place.id },
      h(
        "div",
        { class: "row between" },
        h("h3", {}, place.name),
        h("span", { class: "num" }, p1("km", { km: km(place.distanceKm) })),
      ),
      h(
        "div",
        { class: "chips" },
        h("span", { class: "chip info" }, p1(`kind.${place.kind}`)),
        h("span", { class: "chip warn" }, data.labels.stock),
        place.demo ? h("span", { class: "chip" }, p1("place.demo")) : null,
        h(
          "span",
          { class: place.complete ? "chip done" : "chip" },
          p1("has", { has: place.has, of: place.of }),
        ),
      ),
      place.address ? h("p", { class: "small muted" }, place.address) : null,
      place.openingHours
        ? h("p", { class: "small muted" }, p1("hours", { hours: place.openingHours }))
        : null,
      h(
        "ul",
        { class: "me-lines" },
        place.items.map((it) => itemRow(place, it)),
      ),
      place.totalInr !== null
        ? h("p", {}, h("strong", { class: "num" }, totalText(place, place.totalInr)))
        : null,
      place.unpriced ? h("p", { class: "small muted" }, p1("unpriced", { n: place.unpriced })) : null,
      h(
        "div",
        { class: "row" },
        place.phones.map((ph) =>
          h(
            "a",
            { class: "btn", href: ph.tel },
            svg(Phone),
            p1("call"),
            " ",
            h("span", { class: "num" }, ph.display),
          ),
        ),
        h(
          "a",
          { class: "btn", href: place.directionsUrl, target: "_blank", rel: "noopener" },
          svg(Navigation),
          p1("directions"),
        ),
        data.prescription
          ? h(
              "button",
              { class: "btn primary", type: "button", onclick: () => void sendAhead(place, panel) },
              icon("share"),
              p1("send"),
            )
          : null,
      ),
      data.prescription ? orderSlot : null,
      panel,
      h(
        "p",
        { class: "small faint" },
        place.sourceRef
          ? h(
              "a",
              { href: place.sourceRef, target: "_blank", rel: "noopener" },
              p1("source", { source: place.source }),
            )
          : p1("source", { source: place.source }),
      ),
    );
  };

  /** A list: the first few cards, the rest behind "Show more". */
  const list = (id: string, title: string, places: NearbyPharmacy[], empty: string | null) =>
    h(
      "section",
      { class: "stack", "aria-labelledby": id },
      h("h2", { id }, title),
      places.length
        ? places.slice(0, FIRST).map(placeCard)
        : empty
          ? h("p", { class: "card empty" }, empty)
          : null,
      places.length > FIRST
        ? h(
            "details",
            { class: "stack" },
            h("summary", { class: "btn ghost" }, p1("list.more", { n: places.length - FIRST })),
            places.slice(FIRST).map(placeCard),
          )
        : null,
    );

  // --- The best match, said in her language through fixed phrases (CH-14.R7.1)
  const top = data.pharmacies[0];
  const bestMatch = (): string =>
    !top
      ? p1("say.none")
      : top.complete
        ? p1("say.all", { name: top.name, km: km(top.distanceKm), n: top.of })
        : p1("say.some", { name: top.name, km: km(top.distanceKm), has: top.has, n: top.of });

  return { rxCard, list, bestMatch };
}
