import { AI_TIMEOUT_MS, api, ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { canSpeak, speak, stopSpeaking } from "../voice/speak.ts";
import { logoMark } from "../lib/brand.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";
import { t } from "../../shared/i18n/t.ts";
import { labelDate } from "../../shared/record/provenance.ts";
import { addDays } from "../../shared/time/days.ts";
import { schedule, type ShareRx, type Slot } from "./schedule.ts";

export type Share = {
  firstName: string;
  tokenNo: number;
  date: string;
  language: LangCode;
  languages: LangCode[];
  clinic: string;
  doctor: string;
  instructions: Partial<Record<LangCode, string>>;
  rx: ShareRx[];
};

const isLang = (v: string | null): v is LangCode => LANGUAGES.some((l) => l.code === v);

/** The mark and the name at the start of the top bar. Not a link: she opened this page from her printout. */
export const logo = (): HTMLElement => h("span", { class: "logo" }, logoMark(), "Dictora");

/**
 * The take-home page (`/patient/?code=…`), opened from the QR on her printout, in the patient look and
 * in its phone (index.html): the top bar (the mark, her language), then in the one scrolling part her name, the
 * visit, one Play for all her instructions, her medicines by the time of day (each time with its own Play), the
 * instructions in her language, and the banner. Every word through t() or the instruction words, in her language;
 * the medicine names stay as the doctor wrote them. Only one voice plays at a time, and a tap on its play button
 * pauses or resumes it, through the shared controller in `src/voice/speak.ts`.
 */
export function createTakeHome(
  parts: { top: HTMLElement; main: HTMLElement },
  code: string,
  data: Share,
  first: string | null,
) {
  let lang: LangCode = isLang(first) && data.languages.includes(first) ? first : data.language;
  /** What is playing: "all", a slot key, or nothing. */
  let playing: string | null = null;
  let loading = false;
  const note = h("p", { class: "th-note", role: "status" });

  async function text(): Promise<string> {
    const have = data.instructions[lang];
    if (have) return have;
    const r = await api<{ text: string }>(
      "GET",
      `/share/${encodeURIComponent(code)}/instructions?lang=${encodeURIComponent(lang)}`,
      undefined,
      { timeoutMs: AI_TIMEOUT_MS },
    );
    data.instructions[lang] = r.text;
    return r.text;
  }

  async function play(key: string, words: () => Promise<string>) {
    if (playing === key) {
      stopSpeaking();
      playing = null;
      render();
      return;
    }
    note.textContent = "";
    if (!(await canSpeak(lang))) {
      note.textContent = t("me.noVoice", lang);
      return;
    }
    playing = key;
    render();
    try {
      const r = await speak(await words(), lang, { rate: 0.85 });
      if (r.blocked) note.textContent = t("me.soundBlocked", lang);
    } catch {
      note.textContent = t("me.error", lang);
    } finally {
      if (playing === key) {
        playing = null;
        render();
      }
    }
  }

  // While a voice plays, its button shows pause and a tap pauses or resumes it (src/voice/speak.ts);
  // `data-play` lets that find the button again when the page draws it anew.
  function playButton(): HTMLElement {
    return h(
      "button",
      {
        type: "button",
        id: "play-all",
        class: "btn primary lg block th-play",
        "data-play": "all",
        onclick: () => void play("all", text),
      },
      icon("play", { fill: true }),
      t("me.visit.play", lang),
    );
  }

  function slotHead(s: Slot): HTMLElement {
    return h(
      "div",
      { class: "sec-h" },
      h(
        "h3",
        {},
        s.time ? h("span", { class: "tm mono" }, s.time) : null,
        h("span", { class: "part" }, s.label),
      ),
      h(
        "button",
        {
          type: "button",
          id: `play-${s.key.replace(/\W/g, "")}`,
          class: "icon-btn listen",
          "data-play": `slot-${s.key}`,
          "aria-label": `${t("me.visit.play", lang)}: ${s.label}${s.time ? ` ${s.time}` : ""}`,
          onclick: () => void play(s.key, () => Promise.resolve(s.say)),
        },
        icon("volume"),
      ),
    );
  }

  /** One time of day: its medicines in one card, a hairline between them. */
  function slotCard(s: Slot): HTMLElement {
    return h(
      "ul",
      { class: "dose", "aria-label": s.time ? `${s.label} ${s.time}` : s.label },
      s.items.map((i) =>
        h(
          "li",
          {},
          h("span", { class: "nm", lang: "en" }, i.name),
          i.how || i.duration
            ? h("span", { class: "how" }, [i.how, i.duration].filter(Boolean).join(", "))
            : null,
        ),
      ),
    );
  }

  function languageSelect(): HTMLElement {
    const select = h(
      "select",
      { id: "lang", "aria-label": t("me.language", lang) },
      LANGUAGES.filter((l) => data.languages.includes(l.code)).map((l) =>
        h("option", { value: l.code, lang: l.code.slice(0, 2), selected: l.code === lang || null }, l.native),
      ),
    ) as HTMLSelectElement;
    select.addEventListener("change", () => {
      if (!isLang(select.value)) return;
      stopSpeaking();
      playing = null;
      lang = select.value;
      const url = new URL(location.href);
      url.searchParams.set("lang", lang);
      history.replaceState(null, "", url);
      renderTop();
      void refreshText();
    });
    return h("label", { class: "menu-btn th-lang" }, icon("languages"), select, icon("expand"));
  }

  const textEl = h("div", { class: "card th-text" });

  /** Her instructions in the chosen language: from the page when it has them, else fetched (a shape meanwhile). */
  async function refreshText(): Promise<void> {
    loading = !data.instructions[lang];
    render();
    try {
      const value = await text();
      replace(textEl, h("p", { lang: lang.slice(0, 2) }, value));
    } catch (err) {
      replace(
        textEl,
        h(
          "p",
          { class: "th-error", role: "alert" },
          err instanceof ApiErr && err.status !== 0 ? `${err.message} ${err.hint}` : t("me.offline", lang),
        ),
      );
    } finally {
      loading = false;
      render();
    }
  }

  /** The top bar, outside the scrolling part: drawn again only when her language changes. */
  function renderTop(): void {
    replace(parts.top, logo(), h("span", { class: "sp" }), languageSelect());
  }

  function render(): void {
    document.documentElement.lang = lang.slice(0, 2);
    const slots = schedule(data.rx, lang);
    const until = labelDate(addDays(data.date, 30), lang);
    if (loading)
      replace(textEl, h("span", { class: "skel th-skel" }), h("span", { class: "skel th-skel short" }));
    replace(
      parts.main,
      h(
        "div",
        { class: "p-pad" },
        h(
          "section",
          { class: "greet" },
          h("h1", {}, t("me.home.hello", lang, { name: data.firstName })),
          h("p", {}, t("me.visit.on", lang, { date: labelDate(data.date, lang) })),
          h("p", { class: "src" }, icon("file"), h("span", {}, `${data.doctor}, ${data.clinic}`)),
        ),
        playButton(),
        note,
        slots.length
          ? h(
              "section",
              { class: "th-meds", "aria-labelledby": "meds-title" },
              h("h2", { id: "meds-title", class: "th-title" }, t("me.visit.medicines", lang)),
              slots.flatMap((s) => [slotHead(s), slotCard(s)]),
            )
          : null,
        h(
          "section",
          { class: "th-ins", "aria-labelledby": "ins-title" },
          h("h2", { id: "ins-title", class: "th-title" }, t("me.visit.instructions", lang)),
          textEl,
        ),
        h("p", { class: "th-banner" }, icon("shield", { fill: true }), h("span", {}, t("me.banner", lang))),
        h("p", { class: "th-valid" }, t("p4share.code.until", lang, { time: until })),
      ),
    );
  }

  return {
    start: () => {
      renderTop();
      return refreshText();
    },
  };
}
