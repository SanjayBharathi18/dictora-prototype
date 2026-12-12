import { MY_PHARMACY, type Order, type OrderStatus } from "./data.ts";

/**
 * The only state the roles share: the chosen role, and the orders a patient sends to a pharmacy.
 * Kept in the browser so the demo works with no server: the patient sends an order, switches role,
 * and the pharmacy sees it.
 */
export type Role = "patient" | "doctor" | "pharmacy";

const ROLE_KEY = "dictora:flows:role";
const ORDERS_KEY = "dictora:flows:orders";

export function getRole(): Role | null {
  try {
    const v = sessionStorage.getItem(ROLE_KEY);
    return v === "patient" || v === "doctor" || v === "pharmacy" ? v : null;
  } catch {
    return null;
  }
}

export function setRole(role: Role | null): void {
  try {
    if (role) sessionStorage.setItem(ROLE_KEY, role);
    else sessionStorage.removeItem(ROLE_KEY);
  } catch {
    /* storage unavailable: the role is asked again on each load */
  }
}

/** A first look at the pharmacy screen is never empty: two orders from other patients are already there. */
const SEED: Order[] = [
  {
    id: "o-1001",
    visitId: "v-490",
    pharmacyId: MY_PHARMACY,
    placedAt: "2026-12-12T09:40:00",
    status: "new",
    missing: [],
    note: "",
  },
  {
    id: "o-1000",
    visitId: "v-471",
    pharmacyId: MY_PHARMACY,
    placedAt: "2026-12-12T08:55:00",
    status: "accepted",
    missing: [],
    note: "",
  },
];

export function orders(): Order[] {
  try {
    const raw = localStorage.getItem(ORDERS_KEY);
    if (raw) return JSON.parse(raw) as Order[];
  } catch {
    /* fall through to the seed */
  }
  return structuredClone(SEED);
}

function save(list: Order[]): void {
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: this order is lost on reload */
  }
}

export function placeOrder(visitId: string, pharmacyId: string): Order {
  const list = orders();
  const order: Order = {
    id: `o-${1002 + list.length}`,
    visitId,
    pharmacyId,
    placedAt: new Date().toISOString(),
    status: "new",
    missing: [],
    note: "",
  };
  save([order, ...list]);
  return order;
}

export function updateOrder(id: string, patch: Partial<Pick<Order, "status" | "missing" | "note">>): void {
  save(orders().map((o) => (o.id === id ? { ...o, ...patch } : o)));
}

export function setStatus(id: string, status: OrderStatus): void {
  updateOrder(id, { status });
}

export function resetDemo(): void {
  try {
    localStorage.removeItem(ORDERS_KEY);
  } catch {
    /* nothing to reset */
  }
}
