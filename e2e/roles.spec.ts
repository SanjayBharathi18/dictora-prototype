import { expect, test, type Page } from "@playwright/test";

const path = (page: Page) => new URL(page.url()).pathname;

/**
 * BUG-132: each tab keeps the role it was opened as (CH-18), so a patient tab and a doctor tab can share one
 * browser, as in the knee runbook. Before the fix the role was one per browser, and the patient tab went back
 * to the start page on its next load once the doctor tab had chosen its role.
 */
test("BUG-132: a patient tab and a doctor tab in one browser keep their own roles", async ({ context }) => {
  const patient = await context.newPage();
  await patient.goto("/");
  await patient.getByRole("link", { name: /as patient/ }).click();
  await expect.poll(() => path(patient)).toBe("/me/");

  const doctor = await context.newPage();
  await doctor.goto("/");
  await doctor.getByRole("link", { name: /as doctor/ }).click();
  await expect.poll(() => path(doctor)).toBe("/doctor/");

  await patient.reload();
  await expect.poll(() => path(patient)).toBe("/me/");
  await doctor.reload();
  await expect.poll(() => path(doctor)).toBe("/doctor/");

  // Within one tab the guard still holds: the doctor tab opening a patient page goes to the start page.
  await doctor.goto("/me/");
  await expect.poll(() => path(doctor)).toBe("/");
  await expect(doctor.getByRole("heading", { level: 1, name: "Who is using Dictora?" })).toBeVisible();
});

test("BUG-132: a link opened in a new tab takes the role of the page it opens", async ({ context }) => {
  const first = await context.newPage();
  await first.goto("/");
  await first.getByRole("link", { name: /as patient/ }).click();
  await expect.poll(() => path(first)).toBe("/me/");

  const fresh = await context.newPage();
  await fresh.goto("/doctor/");
  await expect.poll(() => path(fresh)).toBe("/doctor/");
});
