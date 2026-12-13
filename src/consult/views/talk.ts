import { h, icon, replace } from "../../lib/dom.ts";
import { languageName } from "../../../shared/i18n/languages.ts";
import type { State } from "../store.ts";
import type { Handlers } from "../handlers.ts";
import { brief } from "./brief.ts";
import {
  aiText,
  arrive,
  delBtn,
  draftClass,
  firstName,
  kv,
  nextStep,
  once,
  rowH,
  stepTag,
  whereFrom,
} from "./parts.ts";

/** "Dr Vikram" from "Dr Vikram Shetty": how the doctor's lines are labelled. */
export function doctorShort(name: string): string {
  const [a = "", b = ""] = name.split(" ");
  return /^dr\.?$/i.test(a) && b ? `Dr ${b}` : a || "Doctor";
}

/**
 * The kind of speaker, as a class: the doctor ("dr", on the right), the patient ("pt"), not known yet ("unk"), or
 * anyone else ("co": someone with the patient, such as a child's father).
 */
function speakerKind(speaker: string): "dr" | "pt" | "unk" | "co" {
  switch (speaker) {
    case "doctor":
      return "dr";
    case "patient":
      return "pt";
    case "unknown":
      return "unk";
    default:
      return "co";
  }
}

/**
 * Who said a line, for live lines and written-up turns alike: the doctor, the patient (in their language), someone
 * with the patient, or, not known yet, just the language. The one place a speaker gets a name.
 */
function speakerLabel(
  seg: { speaker: string; lang: string; label?: string | null },
  first: string,
  doctor: string,
): string | null {
  const english = seg.lang.startsWith("en");
  const inLang = (who: string) => (english ? who : `${who}, in ${languageName(seg.lang)}`);
  switch (seg.speaker) {
    case "doctor":
      return doctor;
    case "patient":
      return inLang(first);
    case "unknown":
      return english ? null : `In ${languageName(seg.lang)}`;
    default: {
      // Someone with the patient, by their relation when it is known ("Father").
      const who = seg.label ?? "Companion";
      return inLang(who);
    }
  }
}

/*
 * A line that just arrived rises in, once. The lines a reload brings back are already there: they don't.
 */
let primed = false;
const lineIn = (key: string): string => (once(`line:${key}`) && primed ? "enter" : "");

/**
 * The conversation column: each line as it was said, the patient's on the left with English under it, the doctor's
 * on the right; while recording, who is speaking. On the consent step the consent card stands here instead.
 */
export function renderLines(
  s: State,
  hd: Handlers,
  doctor: string,
  els: { consent: HTMLElement; transcript: HTMLElement; head: HTMLElement; speaker: HTMLElement },
): void {
  const consent = s.stage === "consent";
  els.consent.hidden = !consent;
  els.transcript.hidden = consent;
  els.head.hidden = s.stage !== "talk" || !s.visit.consent?.given || s.locked;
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
  if (consent) return;
  const first = firstName(s);
  const lang = s.patient.preferredLanguage;
  replace(
    els.transcript,
    s.segments.length
      ? s.segments.map((seg, i) => {
          const who = speakerLabel(seg, first, doctor);
          return h(
            "li",
            {
              class: `line ${speakerKind(seg.speaker)} ${i >= s.processedSegments ? "pending" : ""} ${lineIn(`${i}:${seg.at}`)}`,
              "data-speaker": seg.speaker,
            },
            who ? h("span", { class: "who2" }, who) : null,
            h("span", { class: "said", lang: seg.lang.slice(0, 2) }, seg.text),
            seg.english && seg.english !== seg.text ? h("span", { class: "en" }, seg.english) : null,
          );
        })
      : h(
          "li",
          { class: "empty-line" },
          s.visit.consent?.given === false
            ? "Recording is off for this patient."
            : s.stage === "talk"
              ? `Tap the mic and talk with ${first}. What is said shows here in ${languageName(lang)}, with English under it.`
              : "No conversation recorded.",
        ),
  );
  primed = true;
}

/** Writing up the conversation: only the real steps, each ticked when it is done. It rises in once, not on every redraw. */
function scribe(lines: number, fresh: boolean): HTMLElement {
  return h(
    "div",
    { class: `scribe ${fresh ? "fresh" : ""}`, role: "status" },
    h(
      "div",
      {},
      h("span", { class: "ok", "aria-hidden": "true" }, icon("check")),
      `Heard ${lines} ${lines === 1 ? "line" : "lines"} of the conversation`,
    ),
    h("div", {}, h("span", { class: "spin", "aria-hidden": "true" }), "Writing it up in English"),
  );
}

/** A value with its tools: the drafted text with where it came from, and Remove. */
function val(id: string, main: (HTMLElement | string | null)[], tools: (HTMLElement | null)[]): HTMLElement {
  return h(
    "div",
    { class: "v-row", "data-item": id },
    h("div", { class: "v-main" }, main),
    h("span", { class: "v-tools" }, tools),
  );
}

/**
 * The Q&A step's panel: before anything is written up, the patient's record in brief; while the lines are written up,
 * its steps; then the complaint, each question and answer with the words it came from, and what was mentioned.
 */
export function renderTalkPane(el: HTMLElement, s: State, hd: Handlers): void {
  const n = s.note;
  const fresh = s.segments.length - s.processedSegments;
  const busy = s.ui.busy?.startsWith("writeup:") ? Number(s.ui.busy.slice(8)) : null;
  const m = n.mentioned;
  const has = !!n.chiefComplaint || n.qa.length > 0 || n.conversation.length > 0;
  const onFile = s.patient.allergies.map((x) => x.toLowerCase());
  const declined = s.visit.consent?.given === false;
  const body =
    busy != null
      ? [rowH("Writing it up", "h-talk"), scribe(busy, once(`scribe:${s.ui.busy}`))]
      : has
        ? [
            rowH(
              "Q&A",
              "h-talk",
              stepTag(s, [...n.qa.map((q) => q.provenance), ...n.conversation.map((t) => t.provenance)]),
            ),
            kv([
              n.chiefComplaint
                ? ["Complaint", h("span", { class: aiText(s, "ai"), id: "chief" }, n.chiefComplaint)]
                : null,
              ...n.qa.map(
                (q) =>
                  [
                    q.question,
                    val(
                      q.id,
                      [
                        h("span", { class: `${aiText(s, q.provenance)} ${arrive(s, q.id)}` }, q.answer),
                        q.flags.length
                          ? h(
                              "span",
                              { class: "chips" },
                              q.flags.map((f) => h("span", { class: "chip warn" }, icon("alert"), f.message)),
                            )
                          : null,
                        whereFrom(q.id, q.originalText || q.sourceText, q.originalLang.slice(0, 2)),
                      ],
                      [s.locked ? null : delBtn(`question: ${q.question}`, () => hd.deleteItem("qa", q.id))],
                    ),
                  ] as [string, HTMLElement],
              ),
              m.allergies.length || m.currentMeds.length
                ? [
                    "Mentioned",
                    h(
                      "span",
                      { class: "chips" },
                      m.allergies.map((a) =>
                        onFile.includes(a.toLowerCase())
                          ? h("span", { class: "chip danger" }, icon("check"), `Allergy: ${a}, on file`)
                          : h(
                              "button",
                              {
                                class: "chip danger",
                                type: "button",
                                onclick: () => hd.addAllergy(a),
                                "aria-label": `Allergy mentioned: ${a}. Add it to the patient's allergies`,
                              },
                              icon("plus"),
                              `Allergy: ${a}. Add to allergies`,
                            ),
                      ),
                      m.currentMeds.map((x) =>
                        h("span", { class: "chip info" }, icon("pill"), `Taking ${x}`),
                      ),
                    ),
                  ]
                : null,
            ]),
            n.conversation.length
              ? h(
                  "details",
                  { class: "convo-en" },
                  h("summary", {}, `The conversation in English (${n.conversation.length})`),
                  h(
                    "ol",
                    { id: "convo" },
                    n.conversation.map((t) =>
                      h(
                        "li",
                        {
                          class: `turn ${speakerKind(t.speaker)} ${draftClass(s, t.provenance)}`,
                          "data-item": t.id,
                          "data-speaker": t.speaker,
                        },
                        h(
                          "span",
                          { class: "who2" },
                          speakerLabel(
                            { speaker: t.speaker, lang: "en-IN", label: t.label },
                            firstName(s),
                            "Doctor",
                          ),
                        ),
                        h("p", {}, t.english),
                        t.original && t.original !== t.english
                          ? h("p", { class: "orig", lang: t.originalLang.slice(0, 2) }, t.original)
                          : null,
                      ),
                    ),
                  ),
                )
              : null,
          ]
        : brief(
            s,
            hd,
            declined
              ? "Recording is off for this patient. Type or dictate the history in the box under the conversation."
              : "The note fills in when you write up the conversation.",
          );
  replace(
    el,
    body,
    busy != null || s.locked
      ? null
      : fresh > 0
        ? h(
            "div",
            { class: "confirm-row" },
            h(
              "button",
              { class: "btn primary", type: "button", id: "talk-process", onclick: () => hd.processTalk() },
              "Write it up now",
              h("span", { class: "count", "aria-hidden": "true" }, String(fresh)),
            ),
          )
        : nextStep(hd, "Diagnosis", "diagnose"),
  );
}
