import { expect, test, type Page } from "@playwright/test";

/**
 * Every play button on the site pauses and resumes with the same tap. The browser voice is a fake here
 * (no sound in CI, no voices installed): it "speaks" a sentence until the test ends it, and counts each pause
 * and resume. Meenakshi opens her visit and taps Play.
 */

type Fake = {
  state: { speaking: boolean; paused: boolean; pauses: number; resumes: number; spoken: number };
  end: () => void;
};

async function fakeVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let current: SpeechSynthesisUtterance | null = null;
    const state = { speaking: false, paused: false, pauses: 0, resumes: 0, spoken: 0 };
    // A voice for each of the app's languages, so every page finds one.
    const voices = ["en-IN", "hi-IN", "kn-IN", "ta-IN", "te-IN", "bn-IN", "mr-IN"].map((lang) => ({
      name: `Fake ${lang}`,
      lang,
      default: lang === "en-IN",
      localService: true,
      voiceURI: `fake-${lang}`,
    }));
    const end = () => {
      const u = current;
      current = null;
      state.speaking = false;
      state.paused = false;
      u?.onend?.call(u, new Event("end") as SpeechSynthesisEvent);
    };
    const fake = {
      get speaking() {
        return state.speaking;
      },
      get paused() {
        return state.paused;
      },
      pending: false,
      onvoiceschanged: null,
      getVoices: () => voices,
      speak(u: SpeechSynthesisUtterance) {
        current = u;
        state.speaking = true;
        state.spoken++;
        setTimeout(() => u.onstart?.call(u, new Event("start") as SpeechSynthesisEvent), 10);
      },
      pause() {
        if (!state.speaking || state.paused) return;
        state.paused = true;
        state.pauses++;
      },
      resume() {
        if (!state.paused) return;
        state.paused = false;
        state.resumes++;
      },
      cancel: end,
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => true,
    };
    // A real utterance takes only a real installed voice: the fake voices need a fake utterance.
    class FakeUtterance {
      text: string;
      voice: unknown = null;
      lang = "";
      rate = 1;
      onstart: ((e: Event) => void) | null = null;
      onend: ((e: Event) => void) | null = null;
      onerror: ((e: Event) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
    Object.defineProperty(window, "speechSynthesis", { value: fake, configurable: true });
    (window as unknown as { __voice: Fake }).__voice = { state, end };
  });
}

const voice = (page: Page) => page.evaluate(() => (window as unknown as { __voice: Fake }).__voice.state);

test("Play becomes Pause while it speaks; the same button pauses, resumes, and is Play again at the end", async ({
  page,
}) => {
  await fakeVoice(page);
  const phone = "9000000021";
  const otp = await page.request.post("/api/auth/otp", { data: { phone } });
  expect(otp.ok()).toBe(true);
  const { demoCode } = (await otp.json()) as { demoCode: string };
  expect((await page.request.post("/api/auth/verify", { data: { phone, code: demoCode } })).ok()).toBe(true);

  await page.goto("/me/#/visit?id=v-meenakshi-1");
  const play = page.locator("main button:has(svg[data-icon='play'])").first();
  await expect(play).toBeEnabled();
  const icon = play.locator("svg");
  const before = await icon.evaluate((el) => el.outerHTML);

  await play.click();
  await expect(play).toHaveAttribute("data-voice", "playing");
  await expect(play).toHaveAttribute("aria-pressed", "true");
  const pauseIcon = await icon.evaluate((el) => el.innerHTML);
  expect(pauseIcon, "the icon changes to pause while it speaks").not.toBe(before);
  expect((await voice(page)).speaking).toBe(true);

  await play.click();
  await expect(play).toHaveAttribute("data-voice", "paused");
  await expect(play).toHaveAttribute("aria-pressed", "false");
  expect(await voice(page)).toMatchObject({ speaking: true, paused: true, pauses: 1, spoken: 1 });
  expect(await icon.evaluate((el) => el.innerHTML), "paused: the play icon").not.toBe(pauseIcon);

  // A paused voice waits: it does not end or move on by itself.
  await page.waitForTimeout(600);
  expect(await voice(page)).toMatchObject({ speaking: true, paused: true, spoken: 1 });

  await play.click();
  await expect(play).toHaveAttribute("data-voice", "playing");
  expect(await voice(page)).toMatchObject({
    speaking: true,
    paused: false,
    pauses: 1,
    resumes: 1,
    spoken: 1,
  });
  expect(await icon.evaluate((el) => el.innerHTML)).toBe(pauseIcon);

  // Each sentence ends in turn; after the last one the button is exactly as it was.
  await expect
    .poll(() =>
      page.evaluate(() => {
        (window as unknown as { __voice: Fake }).__voice.end();
        return document.querySelector("button[data-voice]") !== null;
      }),
    )
    .toBe(false);
  await expect(play).not.toHaveAttribute("aria-pressed");
  expect(await icon.evaluate((el) => el.outerHTML)).toBe(before);

  // And it plays again from the start.
  await play.click();
  await expect(play).toHaveAttribute("data-voice", "playing");
});
