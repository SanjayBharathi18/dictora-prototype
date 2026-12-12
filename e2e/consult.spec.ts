import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * CH-17.T5, zero keys (Rules mode): the doctor's consult, from the queue to the patient sheet. It pins the
 * consult page before it is split into modules. The queue needs no sign-in: with no doctor signed in it shows
 * the default hospital, where the Round 2 patients wait.
 */

test.beforeEach(async ({ request }) => {
  // The start state: Suresh, Lakshmi and Anjali wait in today's queue (local demo: no admin code needed).
  expect((await request.post("/api/demo/reset", { data: {} })).ok()).toBe(true); // JSON, as the pages send
});

/** Wispr Flow types a whole utterance into the focused box in one go; the box then files it by itself. */
async function dictate(page: Page, box: Locator, text: string): Promise<void> {
  await box.focus();
  await page.keyboard.insertText(text);
  await expect(box).toHaveValue(""); // filed
}

test("doctor: queue → consent by tap → Wispr Flow dictation → read-back by tap → confirm → patient sheet", async ({
  page,
}) => {
  const tab = (name: string) => page.locator("#tabs").getByRole("button", { name });

  await test.step("the queue: start a waiting patient", async () => {
    await page.goto("/doctor/");
    const row = page.locator("#queue tbody tr").filter({ hasText: "Suresh Gowda" });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Waiting");
    await row.getByRole("link", { name: /Start/ }).click();
    await expect(page).toHaveURL(/\/consult\/\?visit=/);
    await expect(page.locator("#consult")).toHaveAttribute("aria-busy", "false");
  });
  const visitId = new URL(page.url()).searchParams.get("visit");
  expect(visitId).toBeTruthy();

  await test.step("consent by tap", async () => {
    await expect(page.getByRole("heading", { name: "Patient consent" })).toBeVisible();
    await page.getByRole("button", { name: "Patient agreed (tap)" }).click();
    await expect(page.locator("#consent-body")).toContainText("Consent given (tap, Kannada");
    // The consult moves on to the Q&A step by itself.
    await expect(page.getByRole("heading", { name: /Q&A — talk with the patient/ })).toBeVisible();
  });

  await test.step("Q&A: the complaint, dictated, then written up", async () => {
    const talk = page.getByLabel("Type or dictate conversation lines");
    await dictate(page, talk, "Doctor: What brings you here today?");
    await dictate(page, talk, "Patient: Fever for 3 days, with a sore throat.");
    await expect(page.locator("#transcript li")).toHaveCount(2);
    await page.getByRole("button", { name: "Write it up now" }).click();
    await expect(page.locator("#chief")).toContainText("Chief complaint: Fever for 3 days");
    await expect(page.locator("#convo")).toContainText("Fever for 3 days, with a sore throat.");
  });

  await test.step("Diagnosis: findings and diagnosis in one dictation (Rules mode)", async () => {
    await tab("Diagnosis").click();
    await dictate(
      page,
      page.getByLabel("Dictate findings and diagnosis"),
      "Throat congested, chest clear. Acute pharyngitis.",
    );
    await expect(
      page.locator(".toast").filter({ hasText: "Filed under Examination · Diagnosis (Rules mode)" }),
    ).toBeVisible();
    await expect(page.locator("#exam-list")).toContainText("Throat congested");
    await expect(page.locator("#dx-list")).toContainText("Acute pharyngitis");
    await expect(page.locator("#dx-list .ai-tag")).toHaveText("Rules draft"); // a draft until confirmed
  });

  await test.step("Plan: advice, follow-up and one medicine line", async () => {
    await tab("Plan").click();
    await dictate(
      page,
      page.getByLabel("Dictate the plan"),
      "Warm saline gargles. Review after 5 days. Paracetamol 650 twice a day after food for 5 days.",
    );
    const plan = page.locator("#plan-body");
    await expect(plan).toContainText("1 medicine(s) filed in the Prescription tab.");
    await expect(plan).toContainText("Warm saline gargles");
    await expect(plan).toContainText("Review after 5 days");
    await plan.getByRole("button", { name: "Open Prescription" }).click();
  });

  const row = page.locator("#rx-body tr[data-rx]");
  await test.step("Prescription: the missing dose blocks confirm until it is added in its cell", async () => {
    await expect(
      page.getByRole("heading", { name: /Prescription — medicines, read-back, confirm/ }),
    ).toBeVisible();
    await expect(row).toHaveCount(1);
    for (const text of ["PARACETAMOL", "650 mg", "1-0-1 (BD)", "After food", "5 days", "Pending"])
      await expect(row).toContainText(text);
    const flags = page.locator("#rx-body .flags-row");
    await expect(flags).toContainText("Dose not mentioned");
    await expect(page.locator("#confirm-area")).toContainText("PARACETAMOL: Dose not mentioned");
    await flags.getByRole("button", { name: "Add" }).click();
    const cell = page.getByRole("textbox", { name: "Edit value — type or dictate with Wispr Flow" });
    await cell.fill("1 tablet");
    await cell.press("Enter");
    await expect(row).toContainText("1 tablet");
    await expect(flags).toHaveCount(0);
  });

  await test.step("read-back: “yes” by tap for each row", async () => {
    await page.getByRole("button", { name: "Read back (Dictora read back)" }).click();
    for (let i = await row.count(); i > 0; i--) {
      await expect(page.locator("#readback")).toContainText("Reading back");
      await page.getByRole("button", { name: "Correct", exact: true }).click();
    }
    await expect(page.locator("#readback")).toContainText("All medicines read back and confirmed.");
    await expect(row.locator(".chip.verified")).toHaveText("Yes");
    await expect(page.locator("#confirm-area .blocking")).toHaveCount(0);
  });

  await test.step("confirm: the note is confirmed and locked", async () => {
    await page.getByRole("button", { name: /Confirm prescription/ }).click();
    await expect(page.locator("#done-body")).toContainText("Prescription confirmed");
    await expect(page.locator("#rail")).toContainText("Doctor-verified ·");
    await expect(tab("Diagnosis")).toBeDisabled();
    await expect(page.getByLabel("Dictate medicines")).toBeDisabled();
    const saved = await (await page.request.get(`/api/visits/${visitId}`)).json();
    expect(saved.locked).toBe(true);
    expect(saved.visit.status).toBe("done");
    expect(saved.note.plan.rx).toMatchObject([
      { generic: "Paracetamol", dose: "1 tablet", readBack: "confirmed" },
    ]);
    // Hard rules 4 and 7: the banner, and rule output labelled as such.
    await expect(page.locator("#app-banner")).toContainText(
      "Doctor-verified record. AI-assisted transcription.",
    );
    await expect(page.locator(".app-header .badges")).toContainText("Rules mode");
  });

  await test.step("print: the prescription opens, then the patient sheet", async () => {
    const opened = page.context().waitForEvent("page");
    await page.getByRole("button", { name: "Print prescription" }).click();
    const print = await opened;
    await expect(print).toHaveURL(new RegExp(`/print/\\?visit=${visitId}&doc=rx$`));
    await expect(print.locator("#sheet")).toContainText("PARACETAMOL");
    await print.locator("#doc-switch").getByRole("button", { name: "Patient sheet" }).click();
    await expect(print).toHaveURL(/doc=patient$/);
    const sheet = print.locator("article.patient-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.locator(".verified-stamp")).toContainText("Doctor-verified");
    await expect(sheet.locator(".patient-text")).not.toBeEmpty();
    await expect(sheet.getByRole("alert")).toHaveCount(0);
    await expect(sheet).toContainText("Doctor-verified record. AI-assisted transcription.");
  });
});
