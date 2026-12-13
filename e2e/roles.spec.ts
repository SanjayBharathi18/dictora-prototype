import { expect, test, type Page } from "@playwright/test";

const path = (page: Page) => new URL(page.url()).pathname;

/** A role row on the start page, by its exact name ("Patient or family", "Doctor", "Pharmacy"). */
const roleRow = (page: Page, name: string) => page.getByRole("main").getByRole("link", { name, exact: true });

/**
 * Each tab keeps the role it was opened as, so a patient tab and a doctor tab can share one
 * browser, as in the knee journey. Before the fix the role was one per browser, and the patient tab went back
 * to the start page on its next load once the doctor tab had chosen its role.
 */
test("a patient tab and a doctor tab in one browser keep their own roles", async ({ context }) => {
  const patient = await context.newPage();
  await patient.goto("/");
  await roleRow(patient, "Patient or family").click();
  await expect.poll(() => path(patient)).toBe("/me/");

  const doctor = await context.newPage();
  await doctor.goto("/");
  // Nothing carries over from the patient tab: no "Continue as Patient", every role offered alike.
  await expect(doctor.getByRole("heading", { level: 2, name: "Continue as" })).toBeVisible();
  await expect(doctor.getByRole("link", { name: /^Continue as/ })).toHaveCount(0);
  await roleRow(doctor, "Doctor").click();
  await expect.poll(() => path(doctor)).toBe("/doctor/");

  await patient.reload();
  await expect.poll(() => path(patient)).toBe("/me/");
  await doctor.reload();
  await expect.poll(() => path(doctor)).toBe("/doctor/");

  // Within one tab the guard still holds: the doctor tab opening a patient page goes to the start page.
  await doctor.goto("/me/");
  await expect.poll(() => path(doctor)).toBe("/");
  await expect(
    doctor.getByRole("heading", {
      level: 1,
      name: "The doctor speaks. Dictora understands. You own the record.",
    }),
  ).toBeVisible();
});

test("a link opened in a new tab takes the role of the page it opens", async ({ context }) => {
  const first = await context.newPage();
  await first.goto("/");
  await roleRow(first, "Patient or family").click();
  await expect.poll(() => path(first)).toBe("/me/");

  const fresh = await context.newPage();
  await fresh.goto("/doctor/");
  await expect.poll(() => path(fresh)).toBe("/doctor/");
});

/**
 * Leaving for another role's pages raises the cover, and Back can bring the page out of the browser's
 * back/forward cache exactly as it was left, under that cover. Playwright's Chromium has no back/forward cache, so
 * the test leaves the page as the browser would (a navigation answered "204 No Content" goes nowhere) and then tells
 * it that it was shown again from the cache. Coming back shows no cover (the team's review, 13 Dec): it is gone at
 * once, not lifted.
 */
test("a page shown again from the back/forward cache comes back with no cover", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".cover")).toHaveCount(0);
  await page.route("**/doctor/", (route) => route.fulfill({ status: 204 }));
  await roleRow(page, "Doctor").click();
  await expect(page.locator(".cover")).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("dictora:cover"))).toBe("1");
  expect(path(page)).toBe("/");

  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  expect(await page.locator(".cover").count()).toBe(0); // at once: there is no lift to wait for
  await expect(page.locator("html")).not.toHaveClass(/cover-up/);
  expect(await page.evaluate(() => sessionStorage.getItem("dictora:cover"))).toBeNull();
  await expect(page.getByRole("heading", { level: 2, name: "Continue as" })).toBeVisible();
});

test("Back to a role's page out of the browser's memory makes the tab that role again", async ({ page }) => {
  await page.goto("/doctor/");
  await expect.poll(() => path(page)).toBe("/doctor/");
  // Later in this tab the patient side was chosen; then Back brought this doctor page out of the cache.
  await page.evaluate(() => sessionStorage.setItem("dictora:role", "patient"));
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  expect(await page.evaluate(() => sessionStorage.getItem("dictora:role"))).toBe("doctor");
  await page.goto("/patients/");
  await expect.poll(() => path(page)).toBe("/patients/");
});

/**
 * The team's review, 13 Dec: going forward into a role the cover slides up and the role's page opens under it, up
 * from that page's first frame. The page's script holds that frame, so a slow script shows no page between the two
 * covers, and no crossfade draws the page's own parts (its header, the phone) over the cover. Coming back with
 * Switch role shows no cover at all.
 */
test("the cover goes forward into a role from its first frame; Switch role comes back without one", async ({
  page,
}) => {
  // Each page notes whether a cover was up at its first frame, and counts the frames that had one.
  await page.addInitScript(() => {
    const w = window as unknown as { first?: boolean; covered: number };
    w.covered = 0;
    requestAnimationFrame(() => (w.first = Boolean(document.querySelector(".cover"))));
    const tick = () => {
      if (document.querySelector(".cover")) w.covered += 1;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const seen = (key: "first" | "covered") =>
    page.evaluate((k) => (window as unknown as Record<string, unknown>)[k], key);
  await page.goto("/");
  await expect(page.locator(".cover")).toHaveCount(0); // the first page of the session has its own cover first

  // A slow script for the doctor's page: before the fix its first frame showed the queue with no cover.
  await page.route(/\/assets\/doctor-[\w-]+\.js$/, async (route) => {
    await new Promise((done) => setTimeout(done, 600));
    await route.continue();
  });
  await roleRow(page, "Doctor").click();
  await expect.poll(() => path(page)).toBe("/doctor/");
  await expect.poll(() => seen("first")).toBe(true);
  await expect(page.locator(".cover")).toHaveCount(0); // lifted once the page is drawn

  await page.getByRole("button", { name: /^Menu/ }).click();
  await page.getByRole("link", { name: "Switch role" }).click();
  await expect.poll(() => path(page)).toBe("/");
  await expect(page.getByRole("heading", { level: 2, name: "Continue as" })).toBeVisible();
  await page.waitForTimeout(600);
  expect(await seen("covered")).toBe(0);
  expect(await page.evaluate(() => sessionStorage.getItem("dictora:cover"))).toBeNull();
});
