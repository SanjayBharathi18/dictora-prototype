/**
 * Straight-line distances for P1 (CH-14.R3.3). Every distance is measured from the centre of her home pincode,
 * not along roads, and the screen says so.
 */
export type LatLng = { lat: number; lng: number };

/** The mean Earth radius (IUGG), in km. */
const EARTH_KM = 6371.0088;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** The great-circle distance between two points, in km (haversine). */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** To one decimal, as shown and said: 0.84 → 0.8. */
export function roundKm(km: number): number {
  return Math.round(km * 10) / 10;
}
