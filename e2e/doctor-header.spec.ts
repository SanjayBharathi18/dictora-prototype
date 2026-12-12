import { expect, test } from "@playwright/test";

/**
 * BUG-128: in demo mode the doctor pages' header must fit a 1280 × 800 laptop and a 1024 × 768 tablet, with
 * the longest demo doctor signed in, so the mode badges (hard rule 7) and the header's links stay on screen.
 */
test("BUG-128: the doctor header fits 1280 and 1024 with Dr Vikram signed in; the badges show", async ({
  page,
}) => {
  await page.goto("/doctor/");
  expect((await page.request.post("/api/auth/doctor", { data: { doctorId: "d-vikram" } })).ok()).toBe(true);
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 768 });
    await page.reload();
    await expect(page.getByRole("link", { name: "Shared record" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Inbox/ })).toBeVisible();
    await expect(page.locator(".app-header .badges")).toBeInViewport({ ratio: 1 });
    const size = await page
      .locator(".app-header")
      .evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    expect(size.sw, `header width at ${width}`).toBeLessThanOrEqual(size.cw);
  }
});
