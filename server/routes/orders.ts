import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { ApiError, body, notFound, type Deps } from "../http.ts";
import type { Limits } from "../guard.ts";
import { requireProfile, scopeHospitalId } from "../auth/guard.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { nowIso } from "../db/repos.ts";
import {
  CreateOrderInput,
  OrderStatus,
  UpdateOrderInput,
  type PatientOrder,
  type PharmacyOrder,
} from "../../shared/schemas/orders.ts";
import type { RxItem } from "../../shared/schemas/note.ts";
import { rxDisplayName } from "../../shared/clinical/readback.ts";

type Row = {
  id: string;
  visit_id: string;
  patient_id: string;
  pharmacy_id: string;
  pharmacy_name: string;
  status: OrderStatus;
  missing_json: string;
  note: string;
  created_at: string;
  updated_at: string;
};

/** The next statuses an order may move to. Nothing goes back, and nothing moves on from collected or declined. */
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  new: ["accepted", "declined"],
  accepted: ["ready", "declined"],
  ready: ["collected"],
  collected: [],
  declined: [],
};

/**
 * Patient → pharmacy orders, mounted under `/api` by `server/app.ts`.
 *
 *   POST /me/patients/:pid/orders          { visitId, pharmacyId, pharmacyName }: she sends a confirmed prescription
 *   GET  /me/patients/:pid/orders          her orders, newest first
 *   GET  /pharmacy/orders                  the orders sent to pharmacies, with what filling them needs (no diagnosis
 *                                          and no allergies)
 *   POST /pharmacy/orders/:id              { status?, missing?, note? }: accept, decline, mark ready, mark collected
 *   GET  /doctor/visits/:id/orders         where a prescription of this hospital's was sent
 *
 * Her routes call `requireProfile` first (401, then 403). The pharmacy counter has no login yet, like the
 * pharmacy board; it sees only what filling an order needs.
 */
export function orderRoutes(d: Deps, _limits: Limits): Hono {
  const r = new Hono();

  const rxOf = (visitId: string): RxItem[] => d.repos.notes.tryGet(visitId)?.note.plan.rx ?? [];
  const names = (rx: RxItem[], ids: string[]): string[] =>
    rx.filter((x) => ids.includes(x.id)).map((x) => rxDisplayName(x));
  const base = (o: Row) => ({
    id: o.id,
    visitId: o.visit_id,
    pharmacyId: o.pharmacy_id,
    pharmacyName: o.pharmacy_name,
    status: o.status,
    missing: JSON.parse(o.missing_json) as string[],
    note: o.note,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
  });
  const forPatient = (o: Row): PatientOrder => {
    const b = base(o);
    return { ...b, missingNames: names(rxOf(o.visit_id), b.missing) };
  };
  const hospitals = createHospitals(d.db);
  const forPharmacy = (o: Row): PharmacyOrder | null => {
    const p = d.repos.patients.get(o.patient_id);
    if (!p) return null;
    const v = d.repos.visits.get(o.visit_id);
    return {
      ...base(o),
      patient: {
        firstName: p.name.split(" ")[0] ?? p.name,
        ageYears: p.ageYears,
        sex: p.sex,
      },
      // Who signed it and when, as the printed prescription shows them.
      doctorName: v ? (hospitals.forVisit(v).doctor?.name ?? null) : null,
      prescribedAt: v ? (v.confirmedAt ?? v.visitDate) : null,
      rx: rxOf(o.visit_id),
    };
  };
  const get = (id: string) => d.db.prepare("SELECT * FROM rx_order WHERE id = ?").get(id) as Row | undefined;

  r.post("/me/patients/:pid/orders", async (c) => {
    const { profile } = requireProfile(c, d);
    const input = await body(c, CreateOrderInput);
    const visit = d.repos.visits.get(input.visitId);
    if (!visit || visit.patientId !== profile.patientId || visit.status !== "done")
      throw new ApiError(
        404,
        "not_found",
        "Prescription not found.",
        "Pick one of your doctor-confirmed prescriptions.",
      );
    if (!rxOf(visit.id).length)
      throw new ApiError(
        409,
        "no_medicines",
        "This visit has no medicines to send.",
        "Pick a prescription that has medicines.",
      );
    // The same prescription is sent to the same pharmacy once while that order is still open.
    const open = d.db
      .prepare(
        "SELECT * FROM rx_order WHERE visit_id = ? AND pharmacy_id = ? AND status IN ('new','accepted','ready')",
      )
      .get(visit.id, input.pharmacyId) as Row | undefined;
    if (open) return c.json(forPatient(open));
    const id = randomUUID();
    const at = nowIso();
    d.db
      .prepare(
        "INSERT INTO rx_order (id, visit_id, patient_id, pharmacy_id, pharmacy_name, created_at, updated_at) VALUES (?,?,?,?,?,?,?)",
      )
      .run(id, visit.id, profile.patientId, input.pharmacyId, input.pharmacyName, at, at);
    return c.json(forPatient(get(id)!), 201);
  });

  r.get("/me/patients/:pid/orders", (c) => {
    const { profile } = requireProfile(c, d);
    const rows = d.db
      .prepare("SELECT * FROM rx_order WHERE patient_id = ? ORDER BY created_at DESC")
      .all(profile.patientId) as Row[];
    return c.json({ orders: rows.map(forPatient) });
  });

  r.get("/pharmacy/orders", (c) => {
    const rows = d.db.prepare("SELECT * FROM rx_order ORDER BY created_at DESC LIMIT 200").all() as Row[];
    return c.json({ orders: rows.flatMap((o) => forPharmacy(o) ?? []) });
  });

  r.post("/pharmacy/orders/:id", async (c) => {
    const input = await body(c, UpdateOrderInput);
    const o = get(c.req.param("id"));
    if (!o) throw notFound("Order");
    if (input.status && !NEXT[o.status].includes(input.status))
      throw new ApiError(
        409,
        "bad_transition",
        `An order that is ${o.status} cannot become ${input.status}.`,
        "Reload the board and use the next step shown.",
      );
    if (!input.status && (o.status === "collected" || o.status === "declined"))
      throw new ApiError(409, "order_closed", "This order is closed.", "Open a new order instead.");
    const known = new Set(rxOf(o.visit_id).map((x) => x.id));
    const missing = input.missing?.filter((id) => known.has(id));
    d.db
      .prepare("UPDATE rx_order SET status = ?, missing_json = ?, note = ?, updated_at = ? WHERE id = ?")
      .run(
        input.status ?? o.status,
        missing ? JSON.stringify(missing) : o.missing_json,
        input.note ?? o.note,
        nowIso(),
        o.id,
      );
    return c.json(forPharmacy(get(o.id)!));
  });

  r.get("/doctor/visits/:id/orders", (c) => {
    const visit = d.repos.visits.get(c.req.param("id"));
    if (!visit || visit.hospitalId !== scopeHospitalId(c, d)) throw notFound("Visit");
    const rows = d.db
      .prepare("SELECT * FROM rx_order WHERE visit_id = ? ORDER BY created_at DESC")
      .all(visit.id) as Row[];
    return c.json({ orders: rows.map(forPatient) });
  });

  return r;
}
