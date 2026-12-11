import type { Deps } from "../http.ts";
import { nowIso } from "../db/repos.ts";
import { istDay } from "../../shared/time/days.ts";
import { createRecord } from "../platform/record.ts";
import { hasReference, loadReference } from "./reference.ts";
import { t } from "../../shared/i18n/t.ts";
import { directionsUrl, phoneLinks } from "../../shared/nearby/contact.ts";
import { demoInStock } from "../../shared/nearby/demo-stock.ts";
import { haversineKm, roundKm } from "../../shared/nearby/geo.ts";
import { itemKey, itemName, resolveKey } from "../../shared/nearby/item-key.ts";
import { PMJAY_SOURCE_URL, pmjayProcedure } from "../../shared/nearby/pmjay-note.ts";
import { MAX_KM, ceilingFor, rankPharmacies, stockKey, type RankItem } from "../../shared/nearby/rank.ts";
import { rxLine } from "../../shared/nearby/send-ahead.ts";
import { procedureById } from "../../shared/record/procedures.ts";
import { sourceLabel } from "../../shared/record/provenance.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import type {
  Home,
  HomeInput,
  NearbyItem,
  NearbyPharmacy,
  NearbyResponse,
  NearbyStatus,
  NearbyVisit,
  PlaceKind,
  PriceRow,
} from "../../shared/schemas/nearby.ts";
import type { Profile } from "../../shared/schemas/platform.ts";

/**
 * P1 · my medicines nearby (CH-14): her home pincode, and her prescription ranked against the places near it.
 * Deterministic (C7): no outbound call, no AI. Places and prices are reference data with their sources; stock is
 * demo, and every answer says so (C9). Her pincode is never logged.
 */

type HomeRow = { pincode: string; method: Home["method"]; updated_at: string };
type PlaceRow = {
  id: string;
  name: string;
  kind: PlaceKind;
  lat: number;
  lng: number;
  address: string | null;
  phone: string | null;
  opening_hours: string | null;
  source: string;
  source_ref: string | null;
  demo: number;
};
type PriceDbRow = {
  item_key: string;
  generic: string;
  strength: string;
  form: string;
  pack: string;
  pack_units: number;
  mrp_inr: number;
  per_unit_inr: number;
  price_type: PriceRow["priceType"];
  brand: string | null;
  manufacturer: string | null;
  product_name: string;
  source: string;
  source_url: string;
  as_of: string;
  source_date: string | null;
  notes: string | null;
};

export function createNearby(d: Deps) {
  const record = createRecord(d);

  /** An older database may lack the reference data: it loads on first use. */
  const ensureLoaded = () => {
    if (!hasReference(d.db)) loadReference(d.db);
  };

  const prices = (): PriceRow[] =>
    (d.db.prepare("SELECT * FROM medicine_price ORDER BY id").all() as PriceDbRow[]).map((r) => ({
      itemKey: r.item_key,
      generic: r.generic,
      strength: r.strength,
      form: r.form,
      pack: r.pack,
      packUnits: r.pack_units,
      mrpInr: r.mrp_inr,
      perUnitInr: r.per_unit_inr,
      priceType: r.price_type,
      brand: r.brand,
      manufacturer: r.manufacturer,
      productName: r.product_name,
      source: r.source,
      sourceUrl: r.source_url,
      asOf: r.as_of,
      sourceDate: r.source_date,
      notes: r.notes,
    }));

  const home = (patientId: string): Home => {
    ensureLoaded();
    const row = d.db
      .prepare("SELECT pincode, method, updated_at FROM patient_home WHERE patient_id = ?")
      .get(patientId) as HomeRow | undefined;
    if (!row) return { pincode: null, area: null, known: false, method: null, updatedAt: null };
    const pin = d.db.prepare("SELECT area FROM pincode WHERE pincode = ?").get(row.pincode) as
      { area: string | null } | undefined;
    return {
      pincode: row.pincode,
      area: pin?.area ?? null,
      known: pin !== undefined,
      method: row.method,
      updatedAt: row.updated_at,
    };
  };

  return {
    home,

    /** She, or family for her, says or types it (CH-14.R1.2). Who set it is kept, not logged. */
    setHome(patientId: string, input: HomeInput, accountId: string): Home {
      d.db
        .prepare(
          `INSERT INTO patient_home (patient_id, pincode, method, set_by, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(patient_id) DO UPDATE SET pincode = excluded.pincode, method = excluded.method,
             set_by = excluded.set_by, updated_at = excluded.updated_at`,
        )
        .run(patientId, input.pincode, input.method, accountId, nowIso());
      return home(patientId);
    },

    /**
     * Her prescription (the newest confirmed visit with medicines, or `visitId`) against the places within MAX_KM
     * of her pincode's centre. Null for a `visitId` that is not one of her confirmed visits with medicines.
     */
    nearby(profile: Profile, visitId: string | null, lang: LangCode): NearbyResponse | null {
      const h = home(profile.patientId);
      const plans = record.plans(profile.patientId).filter((p) => p.rx.length > 0);
      const visits: NearbyVisit[] = plans.map((p) => ({
        id: p.visitId,
        date: p.visitDate,
        doctor: p.doctor ?? null,
        hospital: p.hospital ?? null,
        rxCount: p.rx.length,
      }));
      const plan = visitId ? plans.find((p) => p.visitId === visitId) : plans[0];
      if (visitId && !plan) return null;

      const list = prices();
      const priced = [...new Set(list.map((p) => p.itemKey))];
      // One item per product: rows with the same key count once, their lines joined.
      const items: (NearbyItem & { rank: RankItem })[] = [];
      for (const rx of plan?.rx ?? []) {
        const k = itemKey(rx);
        const rank: RankItem = { id: rx.id, key: k.key, brand: k.brand, priced: resolveKey(k, priced) };
        const same = items.find((x) => stockKey(x.rank) === stockKey(rank));
        if (same) {
          same.asPrescribed += `; ${rxLine(rx)}`;
          continue;
        }
        items.push({
          id: rx.id,
          key: k.key,
          name: itemName(rx, k),
          brand: k.brand,
          asPrescribed: rxLine(rx),
          priced: rank.priced,
          ceiling: ceilingFor(rank, list),
          rank,
        });
      }

      let status: NearbyStatus = "ok";
      let pharmacies: NearbyPharmacy[] = [];
      const centre = h.pincode
        ? (d.db.prepare("SELECT lat, lng FROM pincode WHERE pincode = ?").get(h.pincode) as
            { lat: number; lng: number } | undefined)
        : undefined;
      if (!plan) status = "no_rx";
      else if (!h.pincode) status = "no_home";
      else if (!centre) status = "unknown_pincode";
      else {
        const places = (d.db.prepare("SELECT * FROM pharmacy").all() as PlaceRow[]).map((p) => ({
          ...p,
          distanceKm: haversineKm(centre, p),
        }));
        if (!places.some((p) => p.distanceKm <= MAX_KM)) status = "none_near";
        const stock = new Map(
          (
            d.db.prepare("SELECT pharmacy_id, item_key, in_stock FROM pharmacy_stock").all() as {
              pharmacy_id: string;
              item_key: string;
              in_stock: number;
            }[]
          ).map((r) => [`${r.pharmacy_id}\u0000${r.item_key}`, r.in_stock === 1]),
        );
        const ranked = rankPharmacies(
          places,
          items.map((x) => x.rank),
          {
            // A product outside the price list has no stored stock: the same hash, so any prescription works.
            inStock: (p, k) => stock.get(`${p}\u0000${k}`) ?? demoInStock(p, k),
            prices: list,
            maxKm: MAX_KM,
          },
        );
        pharmacies = ranked.map((r) => ({
          id: r.place.id,
          name: r.place.name,
          kind: r.place.kind,
          lat: r.place.lat,
          lng: r.place.lng,
          address: r.place.address,
          phones: phoneLinks(r.place.phone),
          openingHours: r.place.opening_hours,
          distanceKm: roundKm(r.place.distanceKm),
          complete: r.complete,
          has: r.has,
          of: r.of,
          items: r.items,
          missing: r.missing,
          totalInr: r.totalInr,
          unpriced: r.unpriced,
          source: r.place.source,
          sourceRef: r.place.source_ref,
          demo: r.place.demo === 1,
          directionsUrl: directionsUrl(r.place.lat, r.place.lng),
        }));
      }

      const note = plan ? d.repos.notes.tryGet(plan.visitId)?.note : undefined;
      const procedure = note && plan ? pmjayProcedure(note, plan.visitDate, istDay()) : null;
      const visit = plan ? visits.find((v) => v.id === plan.visitId)! : null;
      return {
        status,
        home: h,
        visits,
        visit: visit
          ? {
              ...visit,
              label: sourceLabel("doctor_confirmed", { doctor: visit.doctor, date: visit.date }, lang),
            }
          : null,
        prescription: plan
          ? {
              patientName: profile.name,
              doctor: plan.doctor ?? null,
              hospital: plan.hospital ?? null,
              date: plan.visitDate,
            }
          : null,
        items: items.map(({ rank: _rank, ...item }) => item),
        pharmacies,
        pmjay: procedure
          ? {
              procedure: procedureById(procedure)?.names[lang] ?? procedure,
              text: t("p1.pmjay.text", lang),
              source: t("p1.pmjay.source", lang),
              url: PMJAY_SOURCE_URL,
            }
          : null,
        labels: {
          stock: t("p1.label.stock", lang),
          distance: t("p1.label.distance", lang, { pincode: h.pincode ?? "—" }),
        },
        attribution: ["p1.attr.places", "p1.attr.kendras", "p1.attr.prices", "p1.attr.areas"].map((k) =>
          t(k, lang),
        ),
        maxKm: MAX_KM,
      };
    },
  };
}
