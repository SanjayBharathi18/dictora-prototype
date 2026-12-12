import { z } from "zod";
import { OrderStatus } from "./orders.ts";
import { SourceLabel } from "./platform.ts";

/**
 * Shapes of P1 · my medicines nearby (CH-14). The API returns exactly these. Places and prices are real reference
 * data with their sources; stock is demo, and the response says so (C9).
 */

/** An Indian pincode: 6 digits, not starting with 0. */
const Pincode = z.string().regex(/^[1-9]\d{5}$/, "A pincode is 6 digits and does not start with 0.");

/** `PUT /api/me/patients/:pid/home`: her home pincode, typed or said. */
export const HomeInput = z.object({ pincode: Pincode, method: z.enum(["voice", "typed"]) });
export type HomeInput = z.infer<typeof HomeInput>;

const HomeMethod = z.enum(["voice", "typed", "seed"]);
type HomeMethod = z.infer<typeof HomeMethod>;

/** `GET /api/me/patients/:pid/home`. */
export const Home = z.object({
  /** Null until she gives it. */
  pincode: z.string().nullable(),
  /** India Post's office names for the pincode, as listed; null when the pincode is unknown. */
  area: z.string().nullable(),
  /** The pincode is in P1's table of centres; nothing can be ranked otherwise. */
  known: z.boolean(),
  method: HomeMethod.nullable(),
  updatedAt: z.string().nullable(),
});
export type Home = z.infer<typeof Home>;

export const PlaceKind = z.enum(["pharmacy", "jan_aushadhi", "hospital"]);
export type PlaceKind = z.infer<typeof PlaceKind>;

/** The kinds of row in the price list (server/nearby/data/prices.json). */
const PriceType = z.enum(["jan_aushadhi_mrp", "nppa_ceiling", "brand_mrp"]);
type PriceType = z.infer<typeof PriceType>;

/** Absent and null are the same in the research files. */
const opt = z
  .string()
  .nullish()
  .transform((v) => v ?? null);

/** One row of server/nearby/data/prices.json, as researched (README there). */
export const PriceRow = z.object({
  itemKey: z.string().min(1),
  generic: z.string().min(1),
  strength: z.string().min(1),
  form: z.string().min(1),
  pack: z.string().min(1),
  packUnits: z.number().int().positive(),
  mrpInr: z.number().positive(),
  perUnitInr: z.number().positive(),
  priceType: PriceType,
  brand: opt,
  manufacturer: opt,
  productName: z.string().min(1),
  source: z.string().min(1),
  sourceUrl: z.url(),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceDate: opt,
  notes: opt,
});
export type PriceRow = z.infer<typeof PriceRow>;

/** One row of server/nearby/data/pharmacies.json: an OpenStreetMap pharmacy or a PMBI Jan Aushadhi Kendra. */
export const PlaceRow = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: opt,
  pincode: opt,
  phone: opt,
  openingHours: opt,
  kind: z.enum(["pharmacy", "jan_aushadhi"]),
  source: z.string().min(1),
  sourceRef: opt,
  storeCode: opt,
});
export type PlaceRow = z.infer<typeof PlaceRow>;

/** One row of server/nearby/data/pincodes.json: a pincode's centre (Nominatim) and India Post's office names. */
export const PincodeRow = z.object({
  pincode: z.string().regex(/^[1-9]\d{5}$/),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  area: opt,
  osmLocality: opt,
  group: opt,
  source: z.string().min(1),
  sourceRef: opt,
  areaSourceRef: opt,
  osmRef: opt,
  note: opt,
});
export type PincodeRow = z.infer<typeof PincodeRow>;

/**
 * One price as shown, with its source and date. `representative_mrp` is a brand MRP used for a row that names no
 * listed brand; `nppa_ceiling` is the legal maximum per tablet before GST, shown only as context.
 */
export const PriceRef = z.object({
  type: z.enum(["brand_mrp", "representative_mrp", "jan_aushadhi_mrp", "nppa_ceiling"]),
  mrpInr: z.number(),
  packUnits: z.number(),
  perUnitInr: z.number(),
  productName: z.string(),
  brand: z.string().nullable(),
  source: z.string(),
  sourceUrl: z.string(),
  /** When it was retrieved (YYYY-MM-DD). */
  asOf: z.string(),
  /** The date the source gives (YYYY-MM or YYYY-MM-DD), if any. */
  sourceDate: z.string().nullable(),
  /** The strength the price is for, when the prescription gave none or only part of it. */
  forStrength: z.string().nullable(),
});
export type PriceRef = z.infer<typeof PriceRef>;

/** One medicine of her prescription, as the doctor wrote it, with how P1 keys and prices it. */
export const NearbyItem = z.object({
  /** The prescription row's id. */
  id: z.string(),
  /** `generic|strength|form` (CH-14.R4.1). */
  key: z.string(),
  /** "Paracetamol 650 mg", "Dolo 650 mg (Paracetamol)". */
  name: z.string(),
  brand: z.string().nullable(),
  /** The whole row as prescribed, in English, for the send-ahead text the pharmacy reads. */
  asPrescribed: z.string(),
  /** How to take it, in the reader's language: her visit view's line without the name (BUG-180). */
  howToTake: z.string(),
  /** The doctor's own note on the row, as written (not translated); null when there is none. */
  doctorNote: z.string().nullable(),
  /** The listed product it is stocked and priced as; `exact` false when the row gave no strength. */
  priced: z.object({ key: z.string(), exact: z.boolean() }).nullable(),
  ceiling: PriceRef.nullable(),
});
export type NearbyItem = z.infer<typeof NearbyItem>;

export const PlaceRef = z.object({ id: z.string(), name: z.string(), distanceKm: z.number() });
export type PlaceRef = z.infer<typeof PlaceRef>;

/** Whether this place can give one item: `stock` = not in demo stock; `exact` = a Kendra, and not the exact generic. */
export const PharmacyItem = z.object({
  itemId: z.string(),
  ok: z.boolean(),
  reason: z.enum(["stock", "exact"]).nullable(),
  price: PriceRef.nullable(),
});
export type PharmacyItem = z.infer<typeof PharmacyItem>;

export const Phone = z.object({ display: z.string(), tel: z.string() });
export type Phone = z.infer<typeof Phone>;

export const NearbyPharmacy = z.object({
  id: z.string(),
  /** As written in the source. */
  name: z.string(),
  kind: PlaceKind,
  lat: z.number(),
  lng: z.number(),
  address: z.string().nullable(),
  /** Empty when the source has none: then there is no Call button. */
  phones: z.array(Phone),
  openingHours: z.string().nullable(),
  /** Straight-line from the pincode centre, one decimal. */
  distanceKm: z.number(),
  complete: z.boolean(),
  has: z.number(),
  of: z.number(),
  items: z.array(PharmacyItem),
  missing: z.array(z.object({ itemId: z.string(), nearest: PlaceRef.nullable() })),
  /** One pack of each item it can give that has a price. Null when none has. */
  totalInr: z.number().nullable(),
  /** Items it can give that have no known price. */
  unpriced: z.number(),
  source: z.string(),
  sourceRef: z.string().nullable(),
  /** Fictional (Banyan Tree's own pharmacy), labelled demo. */
  demo: z.boolean(),
  directionsUrl: z.string(),
  /** Her open order of this prescription here (sent, accepted or ready); null: she can send one (BUG-182). */
  order: z.object({ id: z.string(), status: OrderStatus }).nullable(),
});
export type NearbyPharmacy = z.infer<typeof NearbyPharmacy>;

export const NearbyStatus = z.enum(["ok", "no_home", "unknown_pincode", "none_near", "no_rx"]);
export type NearbyStatus = z.infer<typeof NearbyStatus>;

/** A confirmed visit of hers with prescription rows. */
export const NearbyVisit = z.object({
  id: z.string(),
  date: z.string(),
  doctor: z.string().nullable(),
  hospital: z.string().nullable(),
  rxCount: z.number(),
});
export type NearbyVisit = z.infer<typeof NearbyVisit>;

/** `GET /api/me/patients/:pid/nearby?visitId=&lang=`. Labels and the PM-JAY note are in her language. */
export const NearbyResponse = z.object({
  status: NearbyStatus,
  home: Home,
  /** Every visit she can pick, newest first. */
  visits: z.array(NearbyVisit),
  /** The visit used, with its source label (C19). */
  visit: NearbyVisit.extend({ label: SourceLabel }).nullable(),
  /** For the send-ahead text. */
  prescription: z
    .object({
      patientName: z.string(),
      doctor: z.string().nullable(),
      hospital: z.string().nullable(),
      date: z.string(),
    })
    .nullable(),
  items: z.array(NearbyItem),
  /** Ranked: every item first, by distance; then most items, then distance. */
  pharmacies: z.array(NearbyPharmacy),
  pmjay: z
    .object({ procedure: z.string(), text: z.string(), source: z.string(), url: z.string() })
    .nullable(),
  labels: z.object({ stock: z.string(), distance: z.string() }),
  /** Where the places, prices and pincode centres come from, with their licences. */
  attribution: z.array(z.string()),
  maxKm: z.number(),
});
export type NearbyResponse = z.infer<typeof NearbyResponse>;
