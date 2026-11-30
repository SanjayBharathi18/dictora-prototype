import "@fontsource-variable/inter";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/boards.css";
import { api, ApiErr } from "../lib/api.ts";
import { $, h, icon, param, replace } from "../lib/dom.ts";
import { fmtDate } from "../lib/format.ts";
import { canSpeak, configureVoice, speak, stopSpeaking } from "../voice/speak.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import { LANGUAGES } from "../../shared/i18n/languages.ts";

type Share = {
  firstName: string;
  tokenNo: number;
  date: string;
  language: string;
  clinic: string;
  doctor: string;
  visitId: string;
  instructions: Record<string, string>;
};

const main = $("#main");
const code = param("code") ?? "";

try {
  const cfg = await api<AppConfig>("GET", "/config").catch(() => null);
  configureVoice({ cloudTts: cfg?.tts ?? false });
  const data = await api<Share>("GET", `/share/${encodeURIComponent(code)}`);
  let lang = data.language;
  const textEl = h("p", { class: "patient-instructions", lang: lang.slice(0, 2) });
  const note = h("p", { class: "muted" });
  const load = async () => {
    let text = data.instructions[lang];
    if (!text)
      text = (
        await api<{ text: string }>("POST", "/ai/instructions", { visitId: data.visitId, language: lang })
      ).text;
    data.instructions[lang] = text;
    textEl.textContent = text;
    textEl.lang = lang.slice(0, 2);
    note.textContent = (await canSpeak(lang))
      ? ""
      : "This phone has no voice for this language — please read the text or ask the pharmacist.";
  };
  const play = h("button", { class: "btn primary play-big", type: "button" }, icon("play"), "Play");
  play.addEventListener("click", async () => {
    stopSpeaking();
    await speak(textEl.textContent ?? "", lang, { rate: 0.85 });
  });
  const select = h(
    "select",
    { class: "text", "aria-label": "Language" },
    LANGUAGES.map((l) => h("option", { value: l.code, selected: l.code === lang ? true : null }, l.native)),
  ) as HTMLSelectElement;
  select.addEventListener("change", () => {
    lang = select.value;
    void load();
  });
  replace(
    main,
    h(
      "header",
      { class: "patient-head" },
      h("span", { class: "brand" }, h("span", { class: "mark" }, icon("mic")), "Dictora"),
      h("span", { class: "token" }, data.tokenNo),
    ),
    h("h1", {}, `${data.firstName} · ${fmtDate(data.date)}`),
    h("p", { class: "muted" }, `${data.clinic} · ${data.doctor}`),
    h("div", { class: "row" }, play, select),
    textEl,
    note,
    h(
      "p",
      { class: "faint small" },
      "Doctor-verified record. Valid for 30 days. If you have any doubt, ask the pharmacist or the doctor.",
    ),
  );
  await load();
} catch (err) {
  replace(
    main,
    h("h1", {}, "Instructions not found"),
    h(
      "p",
      { class: "muted" },
      err instanceof ApiErr ? err.hint : "Please check the QR code or ask the pharmacist.",
    ),
  );
}
