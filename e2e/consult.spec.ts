import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Zero keys (Rules mode): the doctor's consult, from the queue to the patient sheet. It pins the
 * consult page before it is split into modules. The queue needs no sign-in: with no doctor signed in it shows
 * the default hospital, where the first demo patients wait.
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
    // The queue's contract with this test: each visit is a [data-queue-row] inside #queue.
    const row = page.locator("#queue [data-queue-row]").filter({ hasText: "Suresh Gowda" });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Waiting");
    await row.getByRole("link", { name: /Start/ }).click();
    await expect(page).toHaveURL(/\/consult\/\?visit=/);
    await expect(page.locator("#consult")).toHaveAttribute("aria-busy", "false");
  });
  const visitId = new URL(page.url()).searchParams.get("visit");
  expect(visitId).toBeTruthy();

  await test.step("consent by tap", async () => {
    await expect(page.getByRole("heading", { name: "Recording needs his yes first" })).toBeVisible();
    await expect(page.locator("#tabs [aria-current='step']")).toContainText("Q&A"); // consent opens Q&A
    await page.getByRole("button", { name: "He said yes" }).click();
    await expect(page.locator("#consent-body")).toContainText("Consent given by tap, in Kannada");
    // The consult moves on to the conversation by itself: its dictation box opens.
    await expect(page.getByLabel("Type or dictate conversation lines")).toBeVisible();
    await expect(page.locator("#consent-body")).toBeHidden();
  });

  await test.step("Q&A: the complaint, dictated, then written up", async () => {
    const talk = page.getByLabel("Type or dictate conversation lines");
    await dictate(page, talk, "Doctor: What brings you here today?");
    await dictate(page, talk, "Patient: Fever for 3 days, with a sore throat.");
    await expect(page.locator("#transcript li")).toHaveCount(2);
    await expect(page.locator("#transcript li.line.dr")).toContainText("What brings you here today?");
    await expect(page.locator("#transcript li.line.pt")).toContainText("Fever for 3 days");
    await page.getByRole("button", { name: "Write it up now" }).click();
    const qa = page.locator("#pane-talk .kv");
    await expect(qa).toContainText("Complaint");
    await expect(page.locator("#chief")).toContainText("Fever for 3 days");
    await expect(page.locator("#convo")).toContainText("Fever for 3 days, with a sore throat.");
    await expect(tab("Q&A")).toHaveClass(/\bdone\b/); // the step is ticked
  });

  await test.step("Diagnosis: findings and diagnosis in one dictation (Rules mode)", async () => {
    await tab("Diagnosis").click();
    await dictate(
      page,
      page.getByLabel("Dictate findings and diagnosis"),
      "Throat congested, chest clear. Acute pharyngitis.",
    );
    await expect(
      page.locator(".toast").filter({ hasText: "Filed under Examination and Diagnosis (Rules mode)" }),
    ).toBeVisible();
    await expect(page.locator("#exam-list")).toContainText("Throat congested");
    await expect(page.locator("#dx-list")).toContainText("Acute pharyngitis");
    // A draft until confirmed, and labelled as the rules' output (docs/safety.md).
    await expect(page.locator("#pane-diagnose .row-h .ai-tag")).toHaveText("Rules draft");
    await expect(page.locator("#dx-list .ai-text")).toHaveText("Acute pharyngitis");
  });

  await test.step("Plan: advice, follow-up and one medicine line", async () => {
    await tab("Plan").click();
    await dictate(
      page,
      page.getByLabel("Dictate the plan"),
      "Warm saline gargles. Review after 5 days. Paracetamol 650 twice a day after food for 5 days.",
    );
    const plan = page.locator("#pane-plan");
    await expect(plan).toContainText("1 medicine went to the prescription.");
    await expect(plan).toContainText("Warm saline gargles");
    await expect(plan).toContainText("Review after 5 days");
    await plan.getByRole("button", { name: "Prescription" }).click();
  });

  const row = page.locator("#rx-body [data-rx]");
  await test.step("Prescription: the missing dose blocks confirm until it is added in its cell", async () => {
    await expect(page.getByRole("heading", { name: "Prescription" })).toBeVisible();
    await expect(row).toHaveCount(1);
    for (const text of [
      "PARACETAMOL",
      "650 mg",
      "Dose missing",
      "1-0-1 (BD)",
      "after food",
      "5 days",
      "No dose",
    ])
      await expect(row).toContainText(text);
    const flags = page.locator("#rx-body .flags-row");
    await expect(flags).toContainText("Dose not mentioned");
    await expect(page.locator("#confirm-area")).toContainText("PARACETAMOL: Dose not mentioned");
    await expect(page.locator("#confirm-btn")).toHaveAttribute("aria-disabled", "true");
    await flags.getByRole("button", { name: /Add the dose/ }).click();
    const cell = page.getByRole("textbox", { name: "Edit value, type or dictate with Wispr Flow" });
    await cell.fill("1 tablet");
    await cell.press("Enter");
    await expect(row).toContainText("1 tablet");
    await expect(row).toContainText("Not read yet");
    await expect(flags).toHaveCount(0);
  });

  await test.step("read-back: “yes” by tap for each row", async () => {
    await page.getByRole("button", { name: "Read back", exact: true }).click();
    for (let i = await row.count(); i > 0; i--) {
      await expect(page.locator("#confirm-area")).toContainText(/Reading \d+ of \d+/);
      await expect(page.locator("#rx-body .rxrow.reading")).toHaveCount(1); // the row being read is lit
      await page.getByRole("button", { name: "Yes", exact: true }).click();
    }
    await expect(page.locator("#confirm-area")).toContainText("All medicines read back and confirmed.");
    await expect(row.locator(".chip.verified")).toHaveText("Read back");
    // Nothing blocks Confirm any more.
    await expect(page.locator("#confirm-btn")).toHaveAttribute("aria-disabled", "false");
    await expect(page.locator("#why-confirm")).toHaveText(
      "Hold for about a second. Let go to cancel. Keyboard: press Enter.",
    );
  });

  await test.step("confirm: hold to confirm; the note is signed and locked", async () => {
    // A short press is not a hold. Let go after 300 ms and nothing is confirmed.
    await page.locator("#confirm-btn").click({ delay: 300 });
    await page.waitForTimeout(500); // a confirm sent on press would have landed by now
    expect((await (await page.request.get(`/api/visits/${visitId}`)).json()).locked).toBe(false);
    await expect(page.locator(".toast").filter({ hasText: "Confirmed and signed." })).toHaveCount(0);
    await page.locator("#confirm-btn").click({ delay: 1100 }); // held for --hold-ms (900 ms)
    await expect(page.locator(".toast").filter({ hasText: "Confirmed and signed." })).toBeVisible();
    await expect(page.locator("#decide .sign .stamp")).toContainText("Doctor-verified");
    await expect(page.locator("#rail")).toContainText(/Doctor-verified \d{1,2}:\d{2}/);
    await expect(tab("Diagnosis")).toBeDisabled();
    await expect(page.getByLabel("Dictate medicines")).toBeDisabled();
    const saved = await (await page.request.get(`/api/visits/${visitId}`)).json();
    expect(saved.locked).toBe(true);
    expect(saved.visit.status).toBe("done");
    expect(saved.note.plan.rx).toMatchObject([
      { generic: "Paracetamol", dose: "1 tablet", readBack: "confirmed" },
    ]);
    // Safety rules (docs/safety.md): the banner, and rule output labelled as such.
    await expect(page.locator("#app-banner")).toContainText(
      "Doctor-verified record. AI-assisted transcription.",
    );
    await expect(page.locator(".app-header .badges")).toContainText("Rules mode");
  });

  await test.step("print: the prescription opens, then the patient sheet", async () => {
    await page.locator("#to-send").click();
    const send = page.locator("#done-body");
    await expect(send.getByRole("heading", { name: "Send" })).toBeVisible();
    const opened = page.context().waitForEvent("page");
    await send.getByRole("button", { name: "Print the prescription" }).click();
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
