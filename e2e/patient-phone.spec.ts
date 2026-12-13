import { expect, test, type Cookie, type Page } from "@playwright/test";

/**
 * The patient's screens fit the screen in her own language (Tamil), so nothing scrolls sideways or is
 * cut off. Meenakshi signs in to her own record; each screen is opened fresh. On a 390 px phone the app fills the
 * screen; on a laptop it sits in the phone frame, whose screen is 366 px wide, and must fit there too with Large
 * text on. The phone screen's own scroller (`main`) is measured as well as the page: it hides what overflows.
 */
const SCREENS = [
  "home",
  "record",
  "visit?id=v-meenakshi-1",
  "share",
  "family",
  "cover",
  "nearby",
  "orders",
  "upload",
  "settings",
];

/** One sign-in for the file: a phone gets 3 codes in 10 minutes. */
let session: Cookie[] = [];
test.beforeAll(async ({ request }) => {
  const phone = "9000000021";
  const otp = await request.post("/api/auth/otp", { data: { phone } });
  expect(otp.ok()).toBe(true);
  const { demoCode } = (await otp.json()) as { demoCode: string };
  expect((await request.post("/api/auth/verify", { data: { phone, code: demoCode } })).ok()).toBe(true);
  session = (await request.storageState()).cookies;
});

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

async function signIn(page: Page, opts: { large?: boolean } = {}) {
  await page.context().addCookies(session);
  await at8am(page);
  await page.addInitScript((large) => {
    // The spoken round is already done today, so no microphone opens (home.ts's sessionStorage key).
    const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    sessionStorage.setItem(`dictora:me.said.p-meenakshi.${day}`, "1");
    if (large) localStorage.setItem("dictora:me.largeText", "on");
  }, opts.large === true);
}

/** How far each screen spills past the page's width and past the phone screen's scroller. */
async function walk(page: Page, pageWidth: number) {
  for (const screen of SCREENS) {
    await page.goto("about:blank");
    await page.goto(`/me/#/${screen}`);
    await expect(page.locator("main h1")).toBeAttached();
    await page.waitForLoadState("networkidle");
    const { width, spill } = await page.evaluate(() => {
      const main = document.querySelector("main")!;
      return { width: document.documentElement.scrollWidth, spill: main.scrollWidth - main.clientWidth };
    });
    expect(width, `${screen} is ${width} px wide`).toBeLessThanOrEqual(pageWidth);
    expect(spill, `${screen} spills ${spill} px past the phone screen`).toBeLessThanOrEqual(0);
  }
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("Meenakshi's screens in Tamil fit a 390 px phone", async ({ page }) => {
    await signIn(page);
    await walk(page, 390);
  });
});

test.describe("in the laptop's phone frame", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("Meenakshi's screens in Tamil, with Large text, fit the 366 px phone screen", async ({ page }) => {
    await signIn(page, { large: true });
    await page.goto("/me/#/home");
    await expect(page.locator(".phone-screen")).toHaveJSProperty("clientWidth", 366);
    await expect(page.locator("html")).toHaveClass(/large-text/);
    await walk(page, 1280);
  });
});

/**
 * On a laptop a note beside the phone says what the open screen is for and what to try, in the app's
 * language, naming each button as the screen does. On a phone the app fills the screen, with no note.
 */
test("the note beside the phone follows the screen and the app's language", async ({ page }) => {
  await signIn(page);
  expect((await page.request.patch("/api/me", { data: { uiLanguage: "en-IN" } })).ok()).toBe(true);
  await page.goto("/me/#/home");
  const guide = page.getByRole("complementary", { name: "About this screen" });
  await expect(guide.getByRole("heading", { level: 2, name: "Home" })).toBeVisible();
  await expect(guide.locator("li b").first()).toHaveText("Taken");

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("dialog", { name: "More" }).getByRole("link", { name: "Share with a doctor" }).click();
  await expect(guide.getByRole("heading", { level: 2, name: "Share with a doctor" })).toBeVisible();
  await expect(guide.locator("li b").first()).toHaveText("Stop sharing");

  // The app language lives in Settings (the top bar has no picker once she is in), in the language menu.
  await page.goto("/me/#/settings");
  await page.locator("#me-app-lang").click();
  await page.getByRole("menuitemradio", { name: "தமிழ்" }).click();
  const ta = page.getByRole("complementary", { name: "இந்தத் திரையைப் பற்றி" });
  await expect(ta).toBeVisible(); // saved, and the app redrawn in Tamil
  await page.goto("/me/#/share");
  await expect(ta.getByRole("heading", { level: 2, name: "மருத்துவருடன் பகிருங்கள்" })).toBeVisible();

  // Back to the language the profile gives her, for the screens after this one.
  expect((await page.request.patch("/api/me", { data: { uiLanguage: null } })).ok()).toBe(true);
});

test("on a phone the app fills the screen, with no note", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await signIn(page);
  await page.goto("/me/#/home");
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("#me-guide")).toBeHidden();
  await ctx.close();
});

test("the tab bar opens Today, Record and Nearby; More holds the rest; Settings has no bar or mic", async ({
  page,
}) => {
  await signIn(page);
  expect((await page.request.patch("/api/me", { data: { uiLanguage: "en-IN" } })).ok()).toBe(true);
  await page.goto("/me/#/home");
  const bar = page.getByRole("navigation", { name: "Main" });
  await expect(bar.getByRole("link", { name: "Today", exact: true })).toHaveAttribute("aria-current", "page");
  for (const name of ["Record", "Nearby"])
    await expect(bar.getByRole("link", { name, exact: true })).toBeVisible();
  await expect(bar.getByRole("link")).toHaveCount(4); // Today, Record, the mic, Nearby; More is a button
  await expect(bar.getByRole("link", { name: "Ask about my medicines" })).toBeVisible();

  // Scrolling down shrinks the bar; scrolling up grows it back.
  const main = page.locator("main");
  await main.evaluate((el) => el.scrollTo(0, 400));
  await expect(page.locator("#me-dock")).toHaveClass(/small/);
  await main.evaluate((el) => el.scrollTo(0, 0));
  await expect(page.locator("#me-dock")).not.toHaveClass(/small/);

  // More: only what the bar does not open (no Ask: that is the mic).
  await bar.getByRole("button", { name: "More" }).click();
  const more = page.getByRole("dialog", { name: "More" });
  await expect(more).toBeVisible();
  await expect(more.getByRole("link")).toHaveText([
    "Share with a doctor",
    "Insurance",
    "Family",
    "My orders",
    "Settings",
  ]);
  await more.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect(page.locator(".me-mic")).toHaveCount(0);
  await expect(page.locator(".me-foot")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Switch/ })).toHaveCount(0);

  // A tab's screen has no Back; the tab is marked as the open one.
  await page.goto("/me/#/record");
  await expect(bar.getByRole("link", { name: "Record", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator(".me-back")).toHaveCount(0);
  expect((await page.request.patch("/api/me", { data: { uiLanguage: null } })).ok()).toBe(true);
});

/**
 * Her Download PDF (Nearby, Send prescription) opens the doctor's A5 prescription in a new tab that is still
 * hers: Print / Save as PDF only, with no "Queue" back link and no switch to the hospital's sheets.
 */
test("the prescription PDF from Nearby shows her prescription only", async ({ page, context }) => {
  await signIn(page);
  await context.addInitScript(() => {
    window.print = () => undefined; // the page opens the print dialog itself (auto=1)
  });
  expect((await page.request.patch("/api/me", { data: { uiLanguage: "en-IN" } })).ok()).toBe(true);
  await page.goto("/me/#/nearby");
  await page.getByRole("button", { name: "Send prescription" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Send prescription" });
  const [tab] = await Promise.all([
    context.waitForEvent("page"),
    sheet.getByRole("link", { name: "Download PDF" }).click(),
  ]);
  await expect(tab).toHaveURL(/\/print\/\?visit=[^&]+&doc=rx/);
  await expect(tab.locator("#sheet .print-rx tbody tr").first()).toBeVisible();
  await expect(tab.getByRole("button", { name: "Print / Save as PDF" })).toBeVisible();
  await expect(tab.locator("#print-back")).toHaveCount(0);
  await expect(tab.locator("#doc-switch")).toHaveCount(0);
  await tab.close();
  expect((await page.request.patch("/api/me", { data: { uiLanguage: null } })).ok()).toBe(true);
});
