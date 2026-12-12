import type { PharmacyItem, PlaceKind, PlaceRef, PriceRef, PriceRow } from "../schemas/nearby.ts";
import { roundKm } from "./geo.ts";
import { splitKey } from "./item-key.ts";

/**
 * Ranking and cost for P1 (CH-14.R3, R4). Pure: the caller gives the places with their distances, the items, a
 * stock lookup and the price list.
 *
 *   1. Places within MAX_KM that can give at least one item.
 *   2. Those with every item first, nearest first.
 *   3. Then the most items, nearest first; each missing item names the nearest listed place that has it.
 *
 * A hospital's pharmacy is ranked like any other place (P1.6). No substitute is ever offered (C1): a Jan Aushadhi
 * Kendra counts only for a row that names no brand and is written with exactly its product's generic, strength and
 * form.
 */

/** Places further than this, straight-line from her pincode centre, are not listed. */
export const MAX_KM = 5;

export type RankItem = {
  /** The prescription row's id. */
  id: string;
  /** The row's own key (`generic|strength|form`). */
  key: string;
  /** The brand the row names; null for a generic row. */
  brand: string | null;
  /** The listed product it is stocked and priced as (`resolveKey`). */
  priced: { key: string; exact: boolean } | null;
};

export type RankPlace = { id: string; name: string; kind: PlaceKind; distanceKm: number };

/** Demo stock: whether this place has this key. */
export type Stock = (placeId: string, key: string) => boolean;

export type Sell = { ok: boolean; reason: "stock" | "exact" | null };

export type Ranked<P extends RankPlace> = {
  place: P;
  complete: boolean;
  has: number;
  of: number;
  items: PharmacyItem[];
  missing: { itemId: string; nearest: PlaceRef | null }[];
  totalInr: number | null;
  unpriced: number;
};

/** The key a place stocks the item under: its priced product, else its own key. */
export function stockKey(item: Pick<RankItem, "key" | "priced">): string {
  return item.priced?.key ?? item.key;
}

/** The keys that have a Jan Aushadhi product. */
export function janAushadhiKeys(prices: readonly PriceRow[]): Set<string> {
  return new Set(prices.filter((p) => p.priceType === "jan_aushadhi_mrp").map((p) => p.itemKey));
}

/**
 * Whether a place can give this item: the item is in its demo stock and, for a Jan Aushadhi Kendra, the row is
 * generic and exactly one of its products (else `exact`).
 */
export function canSell(place: RankPlace, item: RankItem, inStock: Stock, jaKeys: ReadonlySet<string>): Sell {
  if (place.kind === "jan_aushadhi") {
    const exact =
      item.brand === null && item.priced !== null && item.priced.exact && jaKeys.has(item.priced.key);
    if (!exact) return { ok: false, reason: "exact" };
  }
  return inStock(place.id, stockKey(item)) ? { ok: true, reason: null } : { ok: false, reason: "stock" };
}

const brandOf = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

function ref(row: PriceRow, type: PriceRef["type"], forStrength: string | null): PriceRef {
  return {
    type,
    mrpInr: row.mrpInr,
    packUnits: row.packUnits,
    perUnitInr: row.perUnitInr,
    productName: row.productName,
    brand: row.brand,
    source: row.source,
    sourceUrl: row.sourceUrl,
    asOf: row.asOf,
    sourceDate: row.sourceDate,
    forStrength,
  };
}

/** The strength a price is for, when the row gave none or only part of it. */
const forStrengthOf = (priced: NonNullable<RankItem["priced"]>) =>
  priced.exact ? null : splitKey(priced.key).strength || null;

/**
 * The price of one pack at this place (CH-14.R4.2). A Kendra: its Jan Aushadhi MRP. Any other place: the MRP of the
 * brand the row names, if listed; else the representative MRP, the first brand listed for the product (the
 * research lists the widely sold brand first). Null when the product has no price.
 */
export function priceFor(
  place: Pick<RankPlace, "kind">,
  item: RankItem,
  prices: readonly PriceRow[],
): PriceRef | null {
  if (!item.priced) return null;
  const { key } = item.priced;
  const forStrength = forStrengthOf(item.priced);
  if (place.kind === "jan_aushadhi") {
    const ja = prices.find((p) => p.itemKey === key && p.priceType === "jan_aushadhi_mrp");
    return ja ? ref(ja, "jan_aushadhi_mrp", forStrength) : null;
  }
  const brands = prices.filter((p) => p.itemKey === key && p.priceType === "brand_mrp");
  const wanted = item.brand ? brandOf(item.brand) : null;
  const own = wanted ? brands.find((p) => p.brand !== null && brandOf(p.brand) === wanted) : undefined;
  if (own) return ref(own, "brand_mrp", forStrength);
  return brands[0] ? ref(brands[0], "representative_mrp", forStrength) : null;
}

/** NPPA's ceiling price per tablet for the product, as context (CH-14.R4.2); null when it is not scheduled. */
export function ceilingFor(item: RankItem, prices: readonly PriceRow[]): PriceRef | null {
  if (!item.priced) return null;
  const { key } = item.priced;
  const row = prices.find((p) => p.itemKey === key && p.priceType === "nppa_ceiling");
  return row ? ref(row, "nppa_ceiling", forStrengthOf(item.priced)) : null;
}

const byDistance = (a: RankPlace, b: RankPlace) =>
  a.distanceKm - b.distanceKm || a.name.localeCompare(b.name);

/** Rupees to the paisa, without float noise (0.1 + 0.2). */
const rupees = (n: number) => Math.round(n * 100) / 100;

export function rankPharmacies<P extends RankPlace>(
  places: readonly P[],
  items: readonly RankItem[],
  ctx: { inStock: Stock; prices: readonly PriceRow[]; maxKm?: number },
): Ranked<P>[] {
  if (!items.length) return [];
  const maxKm = ctx.maxKm ?? MAX_KM;
  const ja = janAushadhiKeys(ctx.prices);
  const near = places.filter((p) => p.distanceKm <= maxKm).sort(byDistance);
  const sells = new Map(near.map((p) => [p.id, items.map((it) => canSell(p, it, ctx.inStock, ja))]));
  const nearestFor = (k: number, except: string): PlaceRef | null => {
    const q = near.find((x) => x.id !== except && sells.get(x.id)![k]!.ok);
    return q ? { id: q.id, name: q.name, distanceKm: roundKm(q.distanceKm) } : null;
  };

  const out: Ranked<P>[] = [];
  for (const place of near) {
    const s = sells.get(place.id)!;
    const has = s.filter((x) => x.ok).length;
    if (!has) continue;
    const rows: PharmacyItem[] = items.map((it, k) => ({
      itemId: it.id,
      ok: s[k]!.ok,
      reason: s[k]!.reason,
      price: s[k]!.ok ? priceFor(place, it, ctx.prices) : null,
    }));
    const priced = rows.filter((r) => r.ok && r.price);
    out.push({
      place,
      complete: has === items.length,
      has,
      of: items.length,
      items: rows,
      missing: items.flatMap((it, k) =>
        s[k]!.ok ? [] : [{ itemId: it.id, nearest: nearestFor(k, place.id) }],
      ),
      totalInr: priced.length ? rupees(priced.reduce((sum, r) => sum + r.price!.mrpInr, 0)) : null,
      unpriced: rows.filter((r) => r.ok && !r.price).length,
    });
  }
  return out.sort(
    (a, b) =>
      Number(b.complete) - Number(a.complete) ||
      (a.complete ? 0 : b.has - a.has) ||
      byDistance(a.place, b.place),
  );
}
