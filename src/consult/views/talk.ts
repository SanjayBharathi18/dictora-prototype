import { h, icon, replace } from "../../lib/dom.ts";
import { fmtTime } from "../../lib/format.ts";
import { languageName } from "../../../shared/i18n/languages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { delBtn, draftClass, tag } from "./parts.ts";

/** The Q&A step: the live transcript, the conversation in English, the Q&A summary and what was mentioned. */
export function renderTalk(
  s: State,
  hd: Handlers,
  els: {
    transcript: HTMLElement;
    convo: HTMLElement;
    qa: HTMLElement;
    qaSummary: HTMLElement;
    chief: HTMLElement;
    mentioned: HTMLElement;
    speaker: HTMLElement;
    lead: HTMLElement;
  },
): void {
  const lang = s.patient.preferredLanguage;
  els.lead.textContent =
    lang === "en-IN"
      ? "Talk normally. Tap the mic (F2) to record; tap again to stop. Dictora writes the conversation up in English."
      : `Talk normally: the patient in ${languageName(lang)}, you in ${languageName(lang)} or English. Tap the mic (F2) to record; tap again to stop. Dictora transcribes, translates and writes the conversation up in English.`;
  replace(
    els.speaker,
    (["unknown", "doctor", "patient"] as const).map((sp) =>
      h(
        "button",
        { type: "button", "aria-pressed": String(s.speaker === sp), onclick: () => hd.setSpeaker(sp) },
        sp === "unknown" ? "Auto" : sp === "doctor" ? "Doctor" : "Patient",
      ),
    ),
  );
  replace(
    els.transcript,
    s.segments.length
      ? s.segments.map((seg, i) =>
          h(
            "li",
            { class: i >= s.processedSegments ? "pending" : "" },
            h(
              "span",
              { class: `who ${seg.speaker}` },
              seg.speaker === "doctor" ? "Dr" : seg.speaker === "patient" ? "Pt" : "··",
            ),
            h(
              "span",
              { class: "said" },
              h("span", { lang: seg.lang.slice(0, 2) }, seg.text),
              seg.english && seg.english !== seg.text ? h("span", { class: "said-en" }, seg.english) : null,
            ),
            h("span", { class: "faint small" }, fmtTime(seg.at)),
          ),
        )
      : h(
          "li",
          { class: "faint empty-line" },
          `Tap the mic (or F2) and talk with the patient. What is said appears here in ${languageName(lang)}, with English below.`,
        ),
  );
  els.chief.textContent = s.note.chiefComplaint ? `Chief complaint: ${s.note.chiefComplaint}` : "";
  replace(
    els.convo,
    s.note.conversation.length
      ? s.note.conversation.map((t) =>
          h(
            "li",
            {
              class: `turn ${t.speaker} ${draftClass(s, t.provenance)} ${s.ui.highlight.has(t.id) ? "new-item" : ""}`,
            },
            h("span", { class: "turn-who" }, t.speaker === "doctor" ? "Doctor" : "Patient"),
            h("p", { class: "turn-en" }, t.english),
            t.original && t.original !== t.english
              ? h("p", { class: "turn-orig", lang: t.originalLang.slice(0, 2) }, t.original)
              : null,
          ),
        )
      : h(
          "li",
          { class: "faint empty-line" },
          "When you stop the mic, the conversation appears here as Doctor and Patient turns in English.",
        ),
  );
  replace(
    els.qa,
    s.note.qa.map((q) =>
      h(
        "li",
        {
          class: `qa-item ${draftClass(s, q.provenance)} ${s.ui.highlight.has(q.id) ? "new-item" : ""}`,
        },
        h(
          "div",
          { class: "row between" },
          h("p", { class: "q" }, h("b", {}, "Q "), q.question),
          h(
            "span",
            { class: "row" },
            tag(s, q.provenance),
            delBtn(`question: ${q.question}`, () => hd.deleteItem("qa", q.id)),
          ),
        ),
        h("p", { class: "a" }, h("b", {}, "A "), q.answer),
        q.flags.length
          ? h(
              "div",
              { class: "chips" },
              q.flags.map((f) => h("span", { class: "chip warn" }, icon("alert"), f.message)),
            )
          : null,
      ),
    ),
  );
  els.qaSummary.hidden = s.note.qa.length === 0;
  const summary = els.qaSummary.querySelector("summary");
  if (summary) summary.textContent = `Clinical Q&A summary (${s.note.qa.length})`;
  const newAllergies = s.note.mentioned.allergies.filter(
    (a) => !s.patient.allergies.map((x) => x.toLowerCase()).includes(a.toLowerCase()),
  );
  replace(
    els.mentioned,
    s.note.mentioned.allergies.length || s.note.mentioned.currentMeds.length
      ? h(
          "div",
          { class: "chips mentioned" },
          s.note.mentioned.allergies.map((a) =>
            newAllergies.includes(a)
              ? h(
                  "button",
                  { class: "chip danger", type: "button", onclick: () => hd.addAllergy(a) },
                  icon("alert"),
                  `Allergy mentioned: ${a} — add to profile`,
                )
              : h("span", { class: "chip danger" }, icon("check"), `Allergy mentioned: ${a} (on file)`),
          ),
          s.note.mentioned.currentMeds.map((m) =>
            h("span", { class: "chip info" }, icon("pill"), `Taking: ${m}`),
          ),
        )
      : null,
  );
}
