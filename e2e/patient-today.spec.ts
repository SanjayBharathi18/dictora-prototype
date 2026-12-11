import { expect, test } from "@playwright/test";

/**
 * CH-16.R5, zero keys: Karthik signs in with the demo code, opens Amma, her record, a visit and its
 * instructions, and answers "Did you take it?" on home by tap. The runbook's beat 1 and 10, in a browser.
 */

test.beforeAll(async ({ request }) => {
  // The start state of the knee journey (local demo: no admin code needed).
  expect((await request.post("/api/demo/reset", { data: {} })).ok()).toBe(true); // JSON, as the pages send
});

test("Karthik: demo code → Amma → record → visit → instructions → “Did you take it?” by tap", async ({
  page,
}) => {
  await page.addInitScript(() => {
    // This tab's demo clock at 08:00, her GP's morning doses due; home's spoken round already done today,
    // so no microphone opens (both are home.ts's sessionStorage keys).
    const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    sessionStorage.setItem("dictora:me.demoTime", "08:00");
    sessionStorage.setItem(`dictora:me.said.p-meenakshi.${day}`, "1");
  });

  await page.goto("/me/");
  await page.getByLabel("Mobile number").fill("9000000022");
  await page.getByRole("button", { name: "Get code" }).click();
  // Demo mode: no SMS; the code is shown and filled in.
  await expect(page.locator("#me-demo-code")).toBeVisible();
  await expect(page.getByLabel("6-digit code")).toHaveValue(/^\d{6}$/);
  await page.getByRole("button", { name: "Sign in" }).click();

  // His only profile, Amma's, opens at once; with more, he picks hers.
  const amma = page.getByRole("button", { name: /Meenakshi Sundaram/ });
  if (await amma.isVisible()) await amma.click();
  await expect(page.getByRole("heading", { level: 1, name: "Medicines for Meenakshi today" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Demo steps/ })).toBeVisible();

  await page.getByRole("link", { name: "My record" }).click();
  await page.locator('article[data-id="v-meenakshi-3"]').getByRole("button", { name: "Open" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Visit · / })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Instructions in your language" })).toBeVisible();
  const instructions = page.locator(".patient-instructions");
  await expect(instructions).not.toHaveText("Loading…");
  await expect(instructions).toContainText(/metformin/i);

  await page.goto("/me/#/home");
  const dose = page
    .locator(".me-dose")
    .filter({ has: page.getByRole("button", { name: "Taken" }) })
    .first();
  const id = await dose.getAttribute("data-id");
  await dose.getByRole("button", { name: "Taken" }).click();
  const answered = page.locator(`.me-dose[data-id="${id}"]`);
  await expect(answered.locator(".chip").first()).toHaveText("Taken");
  await expect(answered.getByRole("button", { name: "Taken" })).toHaveCount(0);
});
