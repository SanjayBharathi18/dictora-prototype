/**
 * Demo stock (CH-14.R2.2, P1.1). No pharmacy shares its stock with us, so the demo simulates it: a seeded hash of
 * the pharmacy and the item says in stock for about 75% of pairs. It is the same on every machine and every run,
 * and it is always labelled "Demo stock". In a pilot, partner pharmacies' daily stock replaces it.
 */
export const DEMO_STOCK_SALT = "dictora-p1-demo-stock-v1";
export const DEMO_STOCK_PERCENT = 75;

/** FNV-1a, 32-bit, over UTF-16 code units. */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function demoInStock(pharmacyId: string, itemKey: string, salt = DEMO_STOCK_SALT): boolean {
  return fnv1a(`${salt}|${pharmacyId}|${itemKey}`) % 100 < DEMO_STOCK_PERCENT;
}
