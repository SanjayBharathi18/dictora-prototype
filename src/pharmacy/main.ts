import "../styles/boards.css";
import { initShell } from "../lib/shell.ts";
import { AI_TIMEOUT_MS, api } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { autoRefresh } from "../lib/refresh.ts";
import { $, h, icon, replace } from "../lib/dom.ts";
import { fmtTime } from "../lib/format.ts";
import { toast } from "../lib/toast.ts";
import { createOrdersBoard } from "./orders.ts";
import "../styles/roles.css";
import { canSpeak, speak } from "../voice/speak.ts";
import { durationLabel, formAbbrev, rxDisplayName, timingLabel } from "../../shared/clinical/readback.ts";
import { languageName } from "../../shared/i18n/languages.ts";
import type { Patient, Visit } from "../../shared/schemas/api.ts";
import type { ConsultationNote } from "../../shared/schemas/note.ts";

await boot(() => initShell("pharmacy"));
type Row = { visit: Visit; patient: Patient; note: ConsultationNote };

async function load(): Promise<void> {
  const { rows } = await api<{ rows: Row[] }>("GET", "/pharmacy");
  replace(
    $("#board"),
    rows.length
      ? rows.map((r) => card(r))
      : h("p", { class: "empty" }, "No confirmed prescriptions yet today."),
  );
}

function card(r: Row): HTMLElement {
  const lang = r.patient.preferredLanguage;
  return h(
    "article",
    { class: `board-card ${r.visit.dispensedAt ? "done" : ""}` },
    h(
      "header",
      {},
      h("span", { class: "token" }, r.visit.tokenNo),
      h(
        "div",
        {},
        h("strong", {}, r.patient.name),
        h(
          "div",
          { class: "muted small" },
          `${r.patient.ageYears ?? "—"} y · ${languageName(lang)} · confirmed ${r.visit.confirmedAt ? fmtTime(r.visit.confirmedAt) : ""}`,
        ),
      ),
    ),
    r.patient.allergies.length
      ? h("span", { class: "chip danger" }, `Allergies: ${r.patient.allergies.join(", ").toUpperCase()}`)
      : null,
    h(
      "ol",
      { class: "rx-lines" },
      r.note.plan.rx.map((x) =>
        h(
          "li",
          {},
          h("strong", {}, `${formAbbrev(x.form)} ${rxDisplayName(x)} ${x.strength ?? ""}`),
          x.brand ? ` (${x.brand})` : "",
          h(
            "div",
            { class: "muted small" },
            [
              x.dose,
              x.frequency === "SOS" ? "when needed" : (x.pattern ?? x.frequency),
              timingLabel(x.timing),
              durationLabel(x),
            ]
              .filter((p) => p && p !== "—")
              .join(" · "),
          ),
        ),
      ),
    ),
    h(
      "div",
      { class: "row" },
      h(
        "button",
        {
          class: "btn",
          type: "button",
          onclick: async () => {
            const t = await api<{ text: string }>(
              "POST",
              "/ai/instructions",
              { visitId: r.visit.id, language: lang },
              { timeoutMs: AI_TIMEOUT_MS },
            );
            if (!(await canSpeak(lang)))
              toast(`No ${languageName(lang)} voice here — show the patient the printed sheet.`, {
                tone: "warn",
              });
            else if ((await speak(t.text, lang, { rate: 0.9 })).blocked)
              toast("The browser blocked sound on this page — click Play again.", { tone: "warn" });
          },
        },
        icon("volume"),
        `Play for patient (${languageName(lang)})`,
      ),
      h(
        "a",
        { class: "btn", href: `/print/?visit=${r.visit.id}&doc=rx`, target: "_blank" },
        icon("printer"),
        "Print",
      ),
    ),
    h(
      "div",
      { class: "row" },
      r.visit.teachBackAt
        ? h("span", { class: "chip verified" }, icon("check"), "Teach-back done")
        : h(
            "button",
            { class: "btn sm", type: "button", onclick: () => void mark(r.visit.id, "teachback") },
            "Patient repeated dosage ✓",
          ),
      r.visit.dispensedAt
        ? h("span", { class: "chip verified" }, icon("check"), "Dispensed")
        : h(
            "button",
            { class: "btn sm primary", type: "button", onclick: () => void mark(r.visit.id, "dispensed") },
            "Mark dispensed",
          ),
    ),
  );
}

async function mark(id: string, field: "dispensed" | "teachback"): Promise<void> {
  await api("POST", `/visits/${id}/mark`, { field });
  await load();
}

const orders = createOrdersBoard($("#orders"));
const loadAll = () => Promise.all([load(), orders.load()]).then(() => undefined);
await boot(loadAll);
autoRefresh(loadAll);
