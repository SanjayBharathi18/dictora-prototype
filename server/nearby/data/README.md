# P1 reference data: pharmacies, prices and pincodes near Jayanagar

Real, sourced reference data for P1 · my medicines nearby (CH-14). The three JSON files are copied unchanged from
the research (retrieved on 2026-12-10, centred on Jayanagar 4th Block, Bengaluru, 12.9250, 77.5938). Every record
keeps its `source` and `sourceRef`/`sourceUrl`. `server/nearby/reference.ts` checks them with zod and loads them
into the tables `pharmacy`, `medicine_price` and `pincode`.

**Stock is not in these files.** P1 simulates it ("demo stock", about 75% of items in stock per place, by a fixed
hash) and says so on every card. Distances are straight-line from the centre of her pincode, not along roads.

| File | Records | What it is | Source | Licence |
|---|---|---|---|---|
| `pharmacies.json` | 40: 35 OpenStreetMap pharmacies, 5 Jan Aushadhi Kendras | Pharmacies within 3 km | OpenStreetMap (Overpass API, data of 2026-12-10); PMBI "Locate Kendra" (https://janaushadhi.gov.in/locate-kendra) | OSM rows: **© OpenStreetMap contributors, ODbL 1.0** (https://www.openstreetmap.org/copyright). Kendra rows: Government of India website data, attribute PMBI / janaushadhi.gov.in |
| `prices.json` | 23 rows for 8 medicines | Jan Aushadhi MRPs, NPPA ceiling prices, brand MRPs | PMBI product MRP list (https://janaushadhi.gov.in/product-portfolio/product-mrp-list); NPPA Pharma Sahi Daam: ceilings under DPCO 2013, S.O. 1575(E) of 25 Mar 2026, and brand MRPs reported to IPDMS for Oct 2026 (https://nppaipdms.gov.in/NPPA/PharmaSahiDaam/searchMedicine) | Government of India data, attribute PMBI and NPPA |
| `pincodes.json` | 15 pincodes | Pincode centres and India Post office names | Centres: OpenStreetMap Nominatim; names: India Post's office directory through api.postalpincode.in (a free, unofficial third-party API) | Centres: **© OpenStreetMap contributors, ODbL 1.0** |

## Privacy

The Jan Aushadhi locator gives each Kendra's contact person and mobile number. They identify private individuals,
so they were **left out**: Kendra rows have `phone: null`, and their names are generated from the store code
("Pradhan Mantri Bhartiya Janaushadhi Kendra PMBJK11523"). `server/nearby.test.ts` checks that no owner or mobile
field is present. OSM phone numbers are the shops' own, as mapped.

## Rules P1 keeps

- A Kendra matches a prescription row only when the row names no brand and is exactly its product's generic,
  strength and form. P1 never offers a generic or a Jan Aushadhi product in place of what the doctor wrote.
- A brand row is priced at that brand's MRP when it is listed; any other row at the first brand listed for the
  product (the research lists the widely sold brand first), labelled as a typical price.
- An NPPA ceiling is per tablet and excludes GST. It is a legal maximum, not an MRP, and is shown only as context.

## Caveats

- OSM is not a complete or current list of pharmacies; names, places, phones and hours are volunteer-mapped.
- 560082 is not a Jayanagar pincode (its centre is 17.6 km away); PMBI still files one Jayanagar Kendra under it.
- Calcium + vitamin D3 is "calcium 500 mg + vitamin D3 250 IU" in both price sources.
- Brand MRPs are as reported to NPPA, not audited. Check each government site's terms before redistributing.
- "Banyan Tree Orthopaedic Hospital Pharmacy" is not in these files: it is fictional demo data, added by the
  loader to show that a hospital's own pharmacy is ranked like any other.
