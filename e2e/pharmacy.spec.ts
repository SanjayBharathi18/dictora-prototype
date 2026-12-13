import { expect, test, type APIRequestContext } from "@playwright/test";

/**
 * The pharmacy board: the header is the mark and "Pharmacy", the banner sits in the
 * footer, and an order opens right below its row, inside the same tile, with the medicines as a table and no
 * allergies. The order comes from the demo patient's app, as in the knee journey.
 */

const ME = "/api/me/patients/p-meenakshi";

type Order = { id: string; visitId: string; rx: { generic: string | null; drugSpoken: string }[] };

/** Meenakshi's family signs in with the demo code and sends her latest prescription to the two nearest pharmacies. */
async function sendOrders(request: APIRequestContext) {
  const phone = "9000000021";
  const { demoCode } = (await (await request.post("/api/auth/otp", { data: { phone } })).json()) as {
    demoCode: string;
  };
  expect((await request.post("/api/auth/verify", { data: { phone, code: demoCode } })).ok()).toBe(true);
  const nearby = (await (await request.get(`${ME}/nearby`)).json()) as {
    visit: { id: string };
    pharmacies: { id: string; name: string }[];
  };
  const orders: Order[] = [];
  for (const p of nearby.pharmacies.slice(0, 2)) {
    const sent = await request.post(`${ME}/orders`, {
      data: { visitId: nearby.visit.id, pharmacyId: p.id, pharmacyName: p.name },
    });
    expect(sent.ok()).toBe(true);
    const { id } = (await sent.json()) as { id: string };
    // The counter's view of it, with the medicines (the patient's own view lists only what is missing).
    const board = (await (await request.get("/api/pharmacy/orders")).json()) as { orders: Order[] };
    orders.push(board.orders.find((o) => o.id === id)!);
  }
  return { orders, pharmacy: nearby.pharmacies[0]! };
}

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/demo/reset", { data: {} })).ok()).toBe(true); // JSON, as the pages send
});

test("an order opens below its row as a table; Accept moves it to Preparing; the PDF opens the A5 prescription", async ({
  page,
  context,
  request,
}) => {
  const { orders, pharmacy } = await sendOrders(request);
  const [order, next] = orders as [Order, Order];
  await page.goto("/pharmacy/");

  // The header is the mark and the page's name: no Orders link, no mode badges (no AI or mic output here), no menu.
  const header = page.locator(".app-header");
  await expect(header.getByRole("heading", { level: 1, name: "Pharmacy" })).toBeVisible();
  await expect(header.getByRole("link", { name: "Orders" })).toHaveCount(0);
  await expect(header.locator(".badges, .badge")).toHaveCount(0);
  await expect(header.getByRole("button")).toHaveCount(0);
  await expect(page.locator("#header-menu")).toHaveCount(0);

  // The banner (docs/safety.md) is at the bottom, under the orders.
  const banner = page.locator("footer .banner");
  await expect(banner).toContainText("Doctor-verified record. AI-assisted transcription.");
  const lists = (await page.locator("#lists").boundingBox())!;
  expect((await banner.boundingBox())!.y).toBeGreaterThanOrEqual(lists.y + lists.height);

  // Her order is one tile in New: the row is the button that opens it, the PDF link sits beside it.
  const tile = page.locator(`li.otile[data-id="${order.id}"]`);
  await expect(page.getByRole("list", { name: "New" }).locator(`li[data-id="${order.id}"]`)).toHaveCount(1);
  const row = page.locator(`#row-${order.id}`);
  await expect(row).toHaveAttribute("aria-expanded", "false");
  const pdf = tile.getByRole("link", { name: "Open the prescription PDF for Meenakshi" });
  await expect(pdf).toHaveAttribute("href", `/print/?visit=${encodeURIComponent(order.visitId)}&doc=rx`);
  await expect(pdf).toHaveAttribute("target", "_blank");

  // Open: the order shows right below its row, in the same tile, with the medicines as a table.
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  const detail = tile.locator(`#${await row.getAttribute("aria-controls")}`);
  await expect(detail).toBeVisible();
  await expect(detail).toContainText(`Sent to ${pharmacy.name} at`);
  await expect(detail).toContainText("Prescribed by");
  const rowBox = (await row.boundingBox())!;
  expect((await detail.boundingBox())!.y).toBeGreaterThanOrEqual(rowBox.y + rowBox.height - 1);
  const table = detail.getByRole("table", { name: "Medicines for Meenakshi" });
  await expect(table.getByRole("columnheader")).toHaveText([
    "Medicine",
    "Quantity",
    "At a time",
    "Food",
    "When",
    "Duration",
  ]);
  await expect(table.getByRole("rowheader")).toHaveCount(order.rx.length);
  // She has a sulfa allergy on her record: the counter is not shown it (the doctor checked it before confirming).
  await expect(page.locator("body")).not.toContainText(/allerg/i);

  // Accept: the order moves to Preparing and stays open, with its next step.
  await detail.getByRole("button", { name: "Accept" }).click();
  await expect(
    page.getByRole("list", { name: "Preparing" }).locator(`li[data-id="${order.id}"]`),
  ).toHaveCount(1);
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expect(detail.getByRole("button", { name: "Mark ready" })).toBeVisible();

  // Escape closes it; N opens the next new order, the other one she sent.
  await page.keyboard.press("Escape");
  await expect(row).toHaveAttribute("aria-expanded", "false");
  await expect(detail).toBeHidden();
  await page.keyboard.press("n");
  await expect(page.locator(`#row-${next.id}`)).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(`#row-${next.id}`)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(`#row-${next.id}`)).toHaveAttribute("aria-expanded", "false");

  // The PDF button opens the doctor's A5 prescription on the print page, in a new tab that is still the counter's.
  const [sheet] = await Promise.all([context.waitForEvent("page"), pdf.click()]);
  await sheet.waitForLoadState();
  const preview = sheet.locator("#sheet");
  for (const x of order.rx) await expect(preview).toContainText((x.generic ?? x.drugSpoken).toUpperCase());
  await expect(sheet.getByRole("button", { name: "Print / Save as PDF" })).toBeVisible();
  await expect(sheet.locator("#print-back")).toHaveText(/Orders/);
  await expect(sheet.locator("#print-back")).toHaveAttribute("href", "/pharmacy/");
  await sheet.close();
});
