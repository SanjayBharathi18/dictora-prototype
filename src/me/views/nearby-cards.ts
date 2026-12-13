import { h, icon, replace, type IconName } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type {
  NearbyItem,
  NearbyPharmacy,
  NearbyResponse,
  PharmacyItem,
  PriceRef,
} from "../../../shared/schemas/nearby.ts";
import type { PatientOrder } from "../../../shared/schemas/orders.ts";
import type { ViewCtx } from "../ctx.ts";

/** Cards shown per list before "Show more". */
const FIRST = 3;

const inr = (n: number) => n.toFixed(2);
/** Stands in for an amount in a sentence, so the amount alone can be set in mono. */
const MARK = "\uE000";
/** A sentence with its amount in mono: "One pack of each: ₹890.36". */
const money = (text: string, amount: string) => {
  const [before = "", after = ""] = text.split(MARK);
  return h("span", {}, before, h("b", { class: "mono" }, amount), after);
};
const km = (n: number) => n.toFixed(1);

let sheets = 0;

/**
 * A bottom sheet: a native modal dialog with the grab bar, a title and Close. Esc,
 * Close or a tap outside closes it, and it leaves the page once closed.
 */
export function openSheet(
  root: HTMLElement,
  o: { title: string; close: string; sub?: string | null },
  ...body: (Node | null)[]
): HTMLDialogElement {
  const id = `sv-sheet-${++sheets}`;
  const close = h(
    "button",
    { class: "icon-btn sv-sheet-x", type: "button", "aria-label": o.close, title: o.close },
    icon("x"),
  );
  const sheet = h(
    "dialog",
    { class: "sheet sv-sheet", "aria-labelledby": id },
    h(
      "div",
      { class: "sv-sheet-in" },
      h(
        "header",
        { class: "sv-sheet-head" },
        h("div", {}, h("h2", { id }, o.title), o.sub ? h("p", { class: "sv-sheet-sub" }, o.sub) : null),
        close,
      ),
      ...body,
    ),
  );
  close.addEventListener("click", () => sheet.close());
  sheet.addEventListener("click", (e) => {
    if (e.target === sheet) sheet.close();
  });
  sheet.addEventListener("close", () => window.setTimeout(() => sheet.remove(), 450));
  root.append(sheet);
  sheet.showModal();
  return sheet;
}

/**
 * A row of a card: an icon tile, a small label over the value (and a quiet note
 * under it, such as where the value came from), a chevron.
 */
export function contextRow(
  ico: IconName,
  label: string,
  value: string,
  onOpen: () => void,
  note: Node | null = null,
): HTMLElement {
  return h(
    "button",
    { class: "sv-row", type: "button", onclick: onOpen },
    h("span", { class: "sv-ri" }, icon(ico)),
    h(
      "span",
      { class: "sv-rt" },
      h("small", {}, label),
      h("strong", {}, value),
      note ? h("span", { class: "sv-rn" }, note) : null,
    ),
    icon("chevron"),
  );
}

/** One choice in a sheet's list: its name, a quiet line under it, and a tick on the one picked. */
export function choiceRow(title: string, sub: string | null, on: boolean, onPick: () => void): HTMLElement {
  return h(
    "button",
    { class: "sv-choice", type: "button", "aria-pressed": on ? "true" : "false", onclick: onPick },
    h("span", { class: "sv-ct" }, h("strong", {}, title), sub ? h("small", {}, sub) : null),
    on ? icon("check") : null,
  );
}

/**
 * What `#/nearby` shows of her prescription and the places, in cards: the prescription as
 * a row that opens its medicines (how to take each in her language, the doctor's note as written, the price cap
 * with its source); each place as a card with its distance, its stock against her list, one pack of each with
 * the prices and their sources behind it, Call, Directions and Send prescription (a sheet: her order to this
 * pharmacy in Dictora, or the prescription's print page to save as a PDF; nothing is sent by itself); and the
 * best match as one sentence of fixed phrases. `p1` reads the view's own `p1.*` keys.
 */
export function nearbyCards(ctx: ViewCtx, p1: ViewCtx["t"], data: NearbyResponse, root: HTMLElement) {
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

  /** Where a price comes from, as a link with its date. */
  const priceSource = (p: PriceRef) =>
    h(
      "a",
      { class: "nb-psrc", href: p.sourceUrl, target: "_blank", rel: "noopener" },
      `${p.source}, ${when(p.sourceDate ?? p.asOf)}`,
    );

  const priceKind = (p: PriceRef, item: NearbyItem) =>
    p.type === "brand_mrp"
      ? p1("price.brand", { brand: p.brand ?? "" })
      : p.type === "jan_aushadhi_mrp"
        ? p1("price.ja")
        : [
            p1("price.typical", { brand: p.brand ?? "" }),
            item.brand ? p1("price.notBrand", { brand: item.brand }) : "",
          ]
            .filter(Boolean)
            .join(", ");

  // --- Her prescription: a row that opens its medicines (its source label stays with it)
  const rxSheet = () => {
    if (!data.visit) return;
    const pick =
      data.visits.length > 1
        ? h(
            "label",
            { class: "nb-pick" },
            h("span", {}, p1("rx.pick")),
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
                    .join(", "),
                ),
              ),
            ),
          )
        : null;
    openSheet(
      root,
      { title: p1("rx.title"), close: ctx.t("me.close"), sub: data.visit.label.text },
      pick,
      h(
        "ul",
        { class: "nb-meds" },
        data.items.map((i) =>
          h(
            "li",
            { "data-item": i.id },
            h("strong", {}, i.name),
            // How to take it in her language; the doctor's own note as written.
            i.howToTake ? h("p", {}, i.howToTake) : null,
            i.doctorNote ? h("p", { class: "nb-note" }, i.doctorNote) : null,
            i.ceiling
              ? h(
                  "p",
                  { class: "nb-cap" },
                  h("span", {}, p1("rx.cap", { price: inr(i.ceiling.perUnitInr) })),
                  priceSource(i.ceiling),
                )
              : null,
          ),
        ),
      ),
    );
  };
  const rxRow = () =>
    data.visit
      ? contextRow(
          "pill",
          p1("rx.title"),
          [data.visit.doctor, labelDate(data.visit.date, lang), p1("rx.count", { n: data.items.length })]
            .filter(Boolean)
            .join(", "),
          rxSheet,
        )
      : null;

  // --- Send prescription: her order to this pharmacy in Dictora, or the prescription as a PDF
  const orderLine = (place: NearbyPharmacy, status: PatientOrder["status"]) =>
    h(
      "p",
      { class: "nb-order" },
      icon("checkCircle", { fill: true }),
      h("span", {}, p1("order.sent", { name: place.name })),
      status === "new" ? null : h("span", { class: "chip info" }, p1(`orders.s.${status}`)),
      h("a", { href: "#/orders" }, p1("order.view")),
    );

  const sendSheet = (place: NearbyPharmacy, card: HTMLElement) => {
    const visit = data.visit;
    if (!visit) return;
    const orderSlot = h("div", { class: "nb-order-slot" });
    // The prescription goes to this pharmacy's orders board. An order still open there comes back as it is.
    const send = async (btn: HTMLButtonElement) => {
      btn.disabled = true;
      try {
        const order = await ctx.api<PatientOrder>(
          "POST",
          `/me/patients/${encodeURIComponent(ctx.patient.patientId)}/orders`,
          { visitId: visit.id, pharmacyId: place.id, pharmacyName: place.name },
        );
        place.order = { id: order.id, status: order.status };
        replace(orderSlot, orderLine(place, order.status));
        card.querySelector(".nb-order")?.remove();
        card.querySelector(".nb-acts")?.before(orderLine(place, order.status));
      } catch {
        btn.disabled = false;
        toast(ctx.t("me.error"), { tone: "danger" });
      }
    };
    if (place.order) orderSlot.append(orderLine(place, place.order.status));
    else {
      const btn = h(
        "button",
        { class: "btn primary lg block", type: "button", onclick: () => void send(btn) },
        icon("send"),
        p1("order"),
      );
      orderSlot.append(btn, h("p", { class: "nb-fine" }, p1("order.note")));
    }
    openSheet(
      root,
      {
        title: p1("send"),
        close: ctx.t("me.close"),
        sub: `${place.name}, ${p1("km", { km: km(place.distanceKm) })}`,
      },
      orderSlot,
      // The prescription's print page, which opens the browser's print dialog: she saves it as a PDF there. "opener",
      // not "noopener": only a tab with an opener gets a copy of this tab's role, so the page shows her prescription
      // alone, without the doctor's back link and document switch. The page is ours.
      h(
        "a",
        {
          class: "btn lg block",
          href: `/print/?visit=${encodeURIComponent(visit.id)}&doc=rx&auto=1`,
          target: "_blank",
          rel: "opener",
        },
        icon("download"),
        p1("pdf"),
      ),
    );
  };

  // --- One place
  const itemRow = (place: NearbyPharmacy, it: PharmacyItem) => {
    const item = items.get(it.itemId);
    if (!item) return null;
    if (it.ok)
      return h(
        "li",
        { class: "ok", "data-item": it.itemId },
        icon("check"),
        h(
          "div",
          {},
          h("strong", {}, item.name),
          it.price
            ? h(
                "p",
                {},
                money(p1("price.pack", { mrp: MARK, units: it.price.packUnits }), inr(it.price.mrpInr)),
                h("span", {}, priceKind(it.price, item)),
                it.price.forStrength
                  ? h("span", {}, p1("price.for", { strength: it.price.forStrength }))
                  : null,
              )
            : h("p", {}, p1("price.none")),
          it.price ? priceSource(it.price) : null,
        ),
      );
    const missing = place.missing.find((m) => m.itemId === it.itemId);
    return h(
      "li",
      { class: "no", "data-item": it.itemId },
      icon("x"),
      h(
        "div",
        {},
        h("strong", {}, item.name),
        h("p", {}, p1(`reason.${it.reason ?? "stock"}`)),
        h(
          "p",
          {},
          missing?.nearest
            ? p1("missing.nearest", { name: missing.nearest.name, km: km(missing.nearest.distanceKm) })
            : p1("missing.none"),
        ),
      ),
    );
  };

  /** One pack of each item, and whether that is every medicine; the amount in mono. */
  const totalLine = (place: NearbyPharmacy) => {
    if (place.totalInr === null) return h("span", {}, p1("price.none"));
    const n = place.has - place.unpriced;
    const text =
      n === place.of ? p1("total", { total: MARK }) : p1("total.some", { n, of: place.of, total: MARK });
    return money(text, inr(place.totalInr));
  };

  const action = (ico: IconName, label: string, attrs: Record<string, string>, onclick?: () => void) =>
    attrs["href"]
      ? h("a", { class: "nb-act", ...attrs }, icon(ico), h("span", {}, label))
      : h(
          "button",
          { class: "nb-act", type: "button", ...attrs, onclick: onclick ?? null },
          icon(ico),
          h("span", {}, label),
        );

  const placeCard = (place: NearbyPharmacy, i: number) => {
    const card = h("article", {
      class: "sv-card nb-place",
      "data-id": place.id,
      style: `--d:${Math.min(i, 4) * 50}`,
    });
    const how = [place.kind === "pharmacy" ? null : p1(`kind.${place.kind}`), place.address]
      .filter(Boolean)
      .join(", ");
    replace(
      card,
      h(
        "div",
        { class: "sv-row1" },
        h("span", { class: "sv-tm mono" }, p1("km", { km: km(place.distanceKm) })),
        h(
          "div",
          { class: "sv-who" },
          h("h3", { class: "sv-nm" }, place.name),
          how ? h("p", { class: "sv-how" }, how) : null,
          place.openingHours ? h("p", { class: "sv-how" }, p1("hours", { hours: place.openingHours })) : null,
        ),
      ),
      h(
        "details",
        { class: "nb-price" },
        h(
          "summary",
          {},
          h(
            "span",
            { class: place.complete ? "chip done" : "chip warn" },
            p1("has", { has: place.has, of: place.of }),
          ),
          totalLine(place),
          icon("expand"),
        ),
        h(
          "div",
          { class: "nb-price-in" },
          h(
            "ul",
            { class: "nb-items" },
            place.items.map((it) => itemRow(place, it)),
          ),
          place.unpriced ? h("p", { class: "nb-fine" }, p1("unpriced", { n: place.unpriced })) : null,
        ),
      ),
      place.order ? orderLine(place, place.order.status) : null,
      h(
        "div",
        { class: "nb-acts" },
        place.phones[0] ? action("phone", p1("call"), { href: place.phones[0].tel }) : null,
        action("directions", p1("directions"), {
          href: place.directionsUrl,
          target: "_blank",
          rel: "noopener",
        }),
        data.visit ? action("send", p1("send"), { "data-primary": "" }, () => sendSheet(place, card)) : null,
      ),
      h(
        "p",
        { class: "src" },
        icon("info"),
        h(
          "span",
          {},
          `${data.labels.stock}. `,
          place.demo ? `${p1("place.demo")}. ` : null,
          place.sourceRef
            ? h(
                "a",
                { href: place.sourceRef, target: "_blank", rel: "noopener" },
                p1("source", { source: place.source }),
              )
            : p1("source", { source: place.source }),
        ),
      ),
    );
    return card;
  };

  /** A list: the first few cards, the rest behind "Show more". */
  const list = (id: string, title: string, places: NearbyPharmacy[], empty: string | null) =>
    h(
      "section",
      { class: "sv-sec", "aria-labelledby": id },
      h("h2", { id }, title),
      places.length
        ? places.slice(0, FIRST).map(placeCard)
        : empty
          ? h("p", { class: "sv-empty" }, empty)
          : null,
      places.length > FIRST
        ? h(
            "details",
            { class: "sv-more" },
            h("summary", { class: "btn ghost block" }, p1("list.more", { n: places.length - FIRST })),
            h("div", { class: "sv-more-in" }, places.slice(FIRST).map(placeCard)),
          )
        : null,
    );

  // --- The best match, said in her language through fixed phrases
  const top = data.pharmacies[0];
  const bestMatch = (): string =>
    !top
      ? p1("say.none")
      : top.complete
        ? p1("say.all", { name: top.name, km: km(top.distanceKm), n: top.of })
        : p1("say.some", { name: top.name, km: km(top.distanceKm), has: top.has, n: top.of });

  return { rxRow, list, bestMatch };
}
