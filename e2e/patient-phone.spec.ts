import { expect, test } from "@playwright/test";

/**
 * BUG-140: on a 390 px phone the patient's screens fit the screen in her own language (Tamil), so nothing
 * scrolls sideways. Meenakshi signs in to her own record; each screen is opened fresh.
 */
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const SCREENS = [
  "home",
  "record",
  "visit?id=v-meenakshi-1",
  "cover",
  "nearby",
  "similar",
  "upload",
  "settings",
];

test("BUG-140: Meenakshi's screens in Tamil fit a 390 px phone", async ({ page }) => {
  await page.addInitScript(() => {
    // Demo clock at 08:00, so home shows doses with their answer buttons; the spoken round is already done
    // today, so no microphone opens (home.ts's sessionStorage keys, as in patient-today.spec.ts).
    const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    sessionStorage.setItem("dictora:me.demoTime", "08:00");
    sessionStorage.setItem(`dictora:me.said.p-meenakshi.${day}`, "1");
  });
  const phone = "9000000021";
  const otp = await page.request.post("/api/auth/otp", { data: { phone } });
  expect(otp.ok()).toBe(true);
  const { demoCode } = (await otp.json()) as { demoCode: string };
  expect((await page.request.post("/api/auth/verify", { data: { phone, code: demoCode } })).ok()).toBe(true);

  for (const screen of SCREENS) {
    await page.goto("about:blank");
    await page.goto(`/me/#/${screen}`);
    await expect(page.locator("main h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, `${screen} is ${width} px wide`).toBeLessThanOrEqual(390);
  }
});
