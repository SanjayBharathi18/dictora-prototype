import type { Phone } from "../schemas/nearby.ts";

/**
 * Call and Directions for a place (CH-14.R5.1, R5.2). Phones are as OpenStreetMap writes them: several in one field
 * ("+91 99006 16965;+91 81477 90774"), with or without +91 or a leading 0. A value that is not an Indian number is
 * dropped, and a place with none gets no Call button.
 */

/** Each phone in a source field, as written and as a `tel:` link. */
export function phoneLinks(raw: string | null | undefined): Phone[] {
  if (!raw) return [];
  const out: Phone[] = [];
  for (const part of raw.split(/[;,/]|\bor\b/)) {
    const display = part.trim();
    const tel = telOf(display);
    if (tel && !out.some((p) => p.tel === tel)) out.push({ display, tel });
  }
  return out;
}

/** "+91 80 4121 0200" → "tel:+918041210200"; "08026632258" → "tel:+918026632258"; "1800 180 1234" stays. */
function telOf(text: string): string | null {
  if (!/\d/.test(text) || /[^\d\s+().-]/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  if (/^1[89]00\d{6,7}$/.test(digits)) return `tel:${digits}`; // toll-free
  const national = text.trim().startsWith("+")
    ? digits.startsWith("91")
      ? digits.slice(2)
      : null
    : digits.replace(/^(?:0091|91(?=\d{10}$)|0(?=\d{10}$))/, "");
  return national && /^[1-9]\d{9}$/.test(national) ? `tel:+91${national}` : null;
}

/** A maps link to the place, from wherever she is: Google Maps opens it in the app or the browser. */
export function directionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
