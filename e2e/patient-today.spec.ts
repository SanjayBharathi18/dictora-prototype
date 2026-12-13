import { expect, test, type Page } from "@playwright/test";

/**
 * Zero keys: Karthik signs in with the demo code, opens Amma, her record, a visit and its
 * instructions, and answers "Did you take it?" on home by tap. Beats 1 and 10 of the knee journey, in a browser.
 */

/**
 * Home at 08:00 IST today, so her GP's morning doses are due with their answer buttons: the today request gets the
 * `?now=` the server honours in demo mode.
 */
async function at8am(page: Page) {
  const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  await page.route(/\/api\/me\/patients\/[^/]+\/today/, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set("now", `${day}T08:00:00+05:30`);
    return route.continue({ url: url.toString() });
  });
}

test.beforeAll(async ({ request }) => {
  // The start state of the knee journey (local demo: no admin code needed).
  expect((await request.post("/api/demo/reset", { data: {} })).ok()).toBe(true); // JSON, as the pages send
});

test("Karthik: demo code → Amma → record → visit → instructions → “Did you take it?” by tap", async ({
  page,
}) => {
  await at8am(page);
  await page.addInitScript(() => {
    // Home's spoken round already done today, so no microphone opens (home.ts's sessionStorage key).
    const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    sessionStorage.setItem(`dictora:me.said.p-meenakshi.${day}`, "1");
  });

  await page.goto("/me/");
  await page.getByLabel("Mobile number").fill("9000000022");
  await page.getByRole("button", { name: "Get code" }).click();
  // Demo mode: no SMS; the code is shown on a chip that fills it in, and six digits sign in by themselves.
  await expect(page.locator("#me-demo-code")).toBeVisible();
  await page.locator("#me-demo-code").click();
  await expect(page.getByLabel("6-digit code")).toHaveValue(/^\d{6}$/);

  // His only profile, Amma's, opens at once; with more, he picks hers.
  const amma = page.getByRole("button", { name: /Meenakshi Sundaram/ });
  if (await amma.isVisible()) await amma.click();
  await expect(page.getByRole("heading", { level: 1, name: "Medicines for Meenakshi today" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Demo steps/ })).toHaveCount(0);

  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Record", exact: true })
    .click();
  await page.locator('a[data-id="v-meenakshi-3"]').click();
  await expect(page.getByRole("heading", { level: 1, name: /^Visit on / })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Instructions in your language" })).toBeVisible();
  const instructions = page.locator(".patient-instructions");
  await expect(instructions).not.toHaveText("Loading…");
  await expect(instructions).toContainText(/metformin/i);

  await page.goto("/me/#/home");
  const taken = { name: "Taken", exact: true } as const;
  const dose = page
    .locator(".me-dose")
    .filter({ has: page.getByRole("button", taken) })
    .first();
  const id = await dose.getAttribute("data-id");
  // The answer shows at once (the highlight moves to Taken) and is saved: it is still there after a reload.
  const saved = page.waitForResponse((r) => r.url().includes("/checkins") && r.request().method() === "POST");
  await dose.getByRole("button", taken).click();
  const answered = () => page.locator(`.me-dose[data-id="${id}"]`).getByRole("button", taken);
  await expect(answered()).toHaveAttribute("aria-pressed", "true");
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(answered()).toHaveAttribute("aria-pressed", "true");
});
