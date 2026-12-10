import { h, icon, replace } from "../lib/dom.ts";
import { fmtDate, fmtDurationLong, fmtTime, sexLabel } from "../lib/format.ts";
import { linkIsLocal } from "../lib/share-link.ts";
import { STAGES, type Stage, type State } from "./store.ts";
import type { Flag, RxItem } from "../../shared/schemas/note.ts";
import {
  amountText,
  durationLabel,
  formAbbrev,
  frequencyLabel,
  rxDisplayName,
  timingLabel,
} from "../../shared/clinical/readback.ts";
import { CONSENT_TEXT, languageName, nativeName } from "../../shared/i18n/languages.ts";
import { blockingIssues } from "../../shared/clinical/gates.ts";
import type { LangCode } from "../../shared/schemas/api.ts";

export type Handlers = {
  goto(stage: Stage): void;
  consent(given: boolean, method: "tap" | "voice"): void;
  askConsent(): void;
  deleteItem(section: string, id: string): void;
  startEdit(id: string, field: string | null): void;
  editRx(id: string, field: string, value: string): void;
  editText(section: "diagnosis" | "qa-answer" | "exam" | "advice", id: string, value: string): void;
  flagAction(rxId: string, flag: Flag, option: string): void;
  addAllergy(allergy: string): void;
  setSpeaker(s: State["speaker"]): void;
  processTalk(): void;
  readBack(): void;
  answer(a: "yes" | "no"): void;
  skipReadBack(): void;
  confirm(): void;
  play(lang: string): void;
  retryInstructions(lang: string): void;
  print(doc: string): void;
  nextPatient(): void;
  lastVisit(): void;
  repeatRx(): void;
  send(channel: "whatsapp" | "sms" | "copy", phone: string): void;
};

const provTag = (p: string) =>
  p === "doctor"
    ? null
    : h(
        "span",
        { class: "ai-tag", title: "Filled by Dictora — check it" },
        p === "rules"
          ? "Rules draft"
          : p === "scripted"
            ? "AI draft (demo)"
            : p === "intake"
              ? "Intake"
              : "AI draft",
      );

/** A confirmed note is the doctor's signed record: no "draft" markers on it (BUG-055). */
const draftClass = (s: State, p: string | null | undefined) =>
  p && p !== "doctor" && !s.locked ? "ai-draft" : "";
const tag = (s: State, p: string) => (s.locked ? null : provTag(p));

export function renderRail(el: HTMLElement, s: State, hd: Handlers): void {
  const p = s.patient;
  const lv = s.lastVisit;
  replace(
    el,
    h(
      "div",
      { class: "patient-card" },
      h(
        "div",
        { class: "row between" },
        h("span", { class: "token big" }, `#${s.visit.tokenNo}`),
        s.locked && s.visit.confirmedAt
          ? h(
              "span",
              { class: "chip verified", title: "Confirmed by the doctor" },
              icon("checkCircle"),
              `Doctor-verified · ${fmtTime(s.visit.confirmedAt)}`,
            )
          : null,
      ),
      // Autosave failed: say so until a save succeeds (BUG-023).
      s.ui.unsaved ? h("p", { class: "chip warn unsaved", role: "status" }, s.ui.unsaved) : null,
      h("h1", { class: "patient-name" }, p.name),
      h(
        "p",
        { class: "muted" },
        `${p.ageYears ?? "—"} y · ${sexLabel(p.sex)} · ${nativeName(p.preferredLanguage)} (${languageName(p.preferredLanguage)})`,
      ),
      h("p", { class: "faint" }, `${p.mrn}${p.phone ? ` · ☎ ••••${p.phone.slice(-5)}` : ""}`),
      h(
        "div",
        { class: "rail-block" },
        h("p", { class: "eyebrow" }, "Allergies"),
        p.allergies.length
          ? h(
              "div",
              { class: "chips" },
              p.allergies.map((a) => h("span", { class: "chip danger" }, icon("octagon"), a.toUpperCase())),
            )
          : h("p", { class: "faint" }, "None recorded"),
      ),
      p.chronic.length
        ? h(
            "div",
            { class: "rail-block" },
            h("p", { class: "eyebrow" }, "Chronic"),
            h(
              "div",
              { class: "chips" },
              p.chronic.map((c) => h("span", { class: "chip" }, c)),
            ),
          )
        : null,
      h(
        "div",
        { class: "rail-block" },
        h("p", { class: "eyebrow" }, "Last visit"),
        lv
          ? h(
              "div",
              { class: "last-visit" },
              h("p", {}, h("strong", {}, fmtDate(lv.date)), ` · ${lv.diagnosis.join("; ") || "—"}`),
              h(
                "ul",
                {},
                lv.rx.map((r) => h("li", {}, r)),
              ),
              s.locked
                ? null
                : h(
                    "div",
                    { class: "row" },
                    h(
                      "button",
                      { class: "btn sm", type: "button", onclick: () => hd.lastVisit() },
                      icon("volume"),
                      "Read out",
                    ),
                    h(
                      "button",
                      { class: "btn sm", type: "button", onclick: () => hd.repeatRx() },
                      icon("history"),
                      "Repeat Rx",
                    ),
                  ),
              h("p", { class: "faint small" }, "Say “Dictora, what did we give last time?”"),
            )
          : h("p", { class: "faint" }, "First visit"),
      ),
    ),
  );
}

export function renderTabs(el: HTMLElement, s: State, hd: Handlers): void {
  const n = s.note;
  const done: Record<Stage, boolean> = {
    consent: !!s.visit.consent,
    talk: n.conversation.length > 0 || n.qa.length > 0,
    diagnose: n.diagnosis.length > 0 || n.findings.exam.length > 0 || n.findings.vitalsProvenance != null,
    plan:
      n.plan.investigations.length + n.plan.nursing.length + n.plan.advice.length > 0 ||
      n.plan.followUp != null,
    review: s.locked,
    done: s.locked,
  };
  const current = (id: Stage) => s.stage === id || (id === "talk" && s.stage === "consent");
  // Arrow keys move between the stage buttons; only the current one is a Tab stop (BUG-058).
  if (!el.hasAttribute("data-arrows")) {
    el.setAttribute("data-arrows", "");
    el.addEventListener("keydown", (e) => {
      const ke = e as KeyboardEvent;
      if (
        ke.altKey ||
        ke.ctrlKey ||
        ke.metaKey ||
        !["ArrowRight", "ArrowLeft", "Home", "End"].includes(ke.key)
      )
        return;
      const tabs = [...el.querySelectorAll<HTMLButtonElement>("button.tab:not([disabled])")];
      const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      ke.preventDefault();
      const last = tabs.length - 1;
      const j =
        ke.key === "Home"
          ? 0
          : ke.key === "End"
            ? last
            : ke.key === "ArrowRight"
              ? i === last
                ? 0
                : i + 1
              : i === 0
                ? last
                : i - 1;
      tabs[j]!.focus();
    });
  }
  replace(
    el,
    h(
      "ol",
      {},
      STAGES.map((st, i) =>
        h(
          "li",
          {},
          h(
            "button",
            {
              type: "button",
              class: "tab",
              "aria-current": current(st.id) ? "step" : null,
              tabindex: current(st.id) ? null : "-1",
              disabled: s.locked && st.id !== "review" ? true : null,
              onclick: () => hd.goto(st.id),
            },
            h("span", { class: "tab-num" }, done[st.id] ? icon("check") : String(i + 1)),
            st.label,
          ),
        ),
      ),
      h(
        "li",
        {},
        h(
          "button",
          {
            type: "button",
            class: "tab",
            "aria-current": s.stage === "done" ? "step" : null,
            tabindex: s.stage === "done" ? null : "-1",
            disabled: s.locked ? null : true,
            title: s.locked ? null : "Confirm the prescription first",
            onclick: () => hd.goto("done"),
          },
          h("span", { class: "tab-num" }, icon("send")),
          "Send",
        ),
      ),
    ),
  );
}

export function renderConsent(el: HTMLElement, s: State, hd: Handlers): void {
  const lang = s.patient.preferredLanguage as LangCode;
  const c = s.visit.consent;
  replace(
    el,
    h(
      "div",
      { class: "consent-card" },
      h("p", { class: "eyebrow" }, `Spoken to the patient in ${languageName(lang)}`),
      h("p", { class: "consent-text", lang: lang.slice(0, 2) }, CONSENT_TEXT[lang]),
      h("p", { class: "muted" }, CONSENT_TEXT["en-IN"]),
      c
        ? h(
            "p",
            { class: `chip ${c.given ? "verified" : "danger"} big-chip` },
            icon(c.given ? "checkCircle" : "x"),
            c.given
              ? `Consent given (${c.method}, ${languageName(c.language)}, ${fmtTime(c.at)})${c.transcript ? ` — “${c.transcript}”` : ""}`
              : "Patient declined — recording is off. You can still dictate your own notes.",
          )
        : null,
      h(
        "div",
        { class: "row" },
        h(
          "button",
          {
            class: "btn primary lg",
            type: "button",
            disabled: s.ui.busy === "consent",
            onclick: () => hd.askConsent(),
          },
          icon("volume"),
          s.ui.busy === "consent"
            ? "Asking… (mic button cancels)"
            : c
              ? "Ask again"
              : "Play & listen for answer",
        ),
        h(
          "button",
          { class: "btn lg", type: "button", onclick: () => hd.consent(true, "tap") },
          icon("check"),
          "Patient agreed (tap)",
        ),
        h(
          "button",
          { class: "btn ghost", type: "button", onclick: () => hd.consent(false, "tap") },
          "Patient declined",
        ),
      ),
    ),
  );
}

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

const VITALS: {
  key: keyof State["note"]["findings"]["vitals"] | "bp" | "temp";
  label: string;
  unit: string;
}[] = [
  { key: "bp", label: "BP", unit: "mmHg" },
  { key: "pulse", label: "Pulse", unit: "/min" },
  { key: "temp", label: "Temp", unit: "" },
  { key: "spo2", label: "SpO2", unit: "%" },
  { key: "respRate", label: "RR", unit: "/min" },
  { key: "weightKg", label: "Weight", unit: "kg" },
  { key: "sugarMgDl", label: "Sugar", unit: "mg/dL" },
];

export function vitalsValue(v: State["note"]["findings"]["vitals"], key: string): string | null {
  if (key === "bp") return v.bpSystolic != null ? `${v.bpSystolic}/${v.bpDiastolic ?? "—"}` : null;
  if (key === "temp") return v.tempValue != null ? `${v.tempValue} °${v.tempUnit ?? "F"}` : null;
  const x = (v as Record<string, unknown>)[key];
  return x == null ? null : String(x);
}

export function renderExam(s: State, hd: Handlers, els: { vitals: HTMLElement; list: HTMLElement }): void {
  const v = s.note.findings.vitals;
  const prov = s.note.findings.vitalsProvenance;
  const vit = VITALS.map((x) => [x, vitalsValue(v, x.key)] as const).filter(([, val]) => val);
  replace(els.vitals);
  els.vitals.hidden = true;
  const items = s.note.findings.exam;
  replace(
    els.list,
    vit.length || items.length || s.note.findings.notes
      ? h(
          "ul",
          { class: "bullets" },
          vit.length
            ? h(
                "li",
                { class: draftClass(s, prov) },
                h("b", {}, "Vitals: "),
                h(
                  "span",
                  { class: "num" },
                  vit
                    .map(([x, val]) => `${x.label} ${val}${x.key !== "temp" && x.unit ? ` ${x.unit}` : ""}`)
                    .join(" · "),
                ),
                " ",
                prov ? tag(s, prov) : null,
              )
            : null,
          items.map((e) =>
            h(
              "li",
              {
                class: `${draftClass(s, e.provenance)} ${s.ui.highlight.has(e.id) ? "new-item" : ""}`,
              },
              e.system !== "Other" && e.system !== "General" ? h("b", {}, `${e.system}: `) : null,
              e.finding,
              " ",
              tag(s, e.provenance),
              s.locked ? null : delBtn(`finding: ${e.finding}`, () => hd.deleteItem("exam", e.id)),
            ),
          ),
          s.note.findings.notes ? h("li", {}, h("b", {}, "Notes: "), s.note.findings.notes) : null,
        )
      : h(
          "p",
          { class: "faint empty-line" },
          "Vitals and examination findings you speak appear here as bullets.",
        ),
  );
}

export function renderDx(el: HTMLElement, s: State, hd: Handlers): void {
  replace(
    el,
    s.note.diagnosis.length
      ? h(
          "ul",
          { class: "bullets dx-list" },
          s.note.diagnosis.map((d) =>
            h(
              "li",
              {
                class: `dx ${draftClass(s, d.provenance)} ${s.ui.highlight.has(d.id) ? "new-item" : ""}`,
              },
              s.ui.editing?.id === d.id
                ? editInput(d.text, (v) => hd.editText("diagnosis", d.id, v))
                : h(
                    "button",
                    {
                      class: "linklike dx-text",
                      type: "button",
                      title: "Click to edit",
                      onclick: () => hd.startEdit(d.id, "text"),
                    },
                    d.text,
                  ),
              " ",
              d.kind !== "provisional"
                ? h(
                    "span",
                    {
                      class: `chip ${d.kind === "rule_out" ? "warn" : d.kind === "final" ? "verified" : "info"}`,
                    },
                    d.kind === "rule_out" ? "Rule out" : d.kind === "differential" ? "Differential" : "Final",
                  )
                : null,
              tag(s, d.provenance),
              s.locked ? null : delBtn(`diagnosis: ${d.text}`, () => hd.deleteItem("diagnosis", d.id)),
            ),
          ),
        )
      : h(
          "p",
          { class: "faint empty-line" },
          "The diagnosis you dictate appears here as bullets, exactly as said.",
        ),
  );
}

/** "what" names the item, so a screen reader hears "Remove Paracetamol", not ten "Remove"s (BUG-059). */
function delBtn(what: string, fn: () => void): HTMLElement {
  const name = `Remove ${what.length > 60 ? `${what.slice(0, 57)}…` : what}`;
  return h(
    "button",
    { class: "icon-btn tiny", type: "button", "aria-label": name, title: name, onclick: fn },
    icon("x"),
  );
}

/** `commit` also gets the control focus moved to, if the edit ended by clicking one. */
function editInput(value: string, commit: (v: string, next: HTMLElement | null) => void): HTMLElement {
  const input = h("input", {
    class: "text cell-input",
    value,
    "aria-label": "Edit value — type or dictate with Wispr Flow",
  }) as HTMLInputElement;
  let done = false;
  const finish = (next: HTMLElement | null = null) => {
    if (done) return;
    done = true;
    commit(input.value, next);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") finish();
    if (e.key === "Escape") {
      done = true;
      commit(value, null);
    }
  });
  input.addEventListener("blur", (e) =>
    finish(e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null),
  );
  queueMicrotask(() => {
    input.focus();
    input.select();
  });
  return input;
}

function flagChip(rx: RxItem, f: Flag, hd: Handlers): HTMLElement {
  const chip = h(
    "div",
    { class: `flag ${f.severity}` },
    icon(f.severity === "red" ? "octagon" : "alert"),
    h("span", {}, f.message),
  );
  if (f.kind === "sound_alike") {
    for (const o of f.options)
      chip.append(
        h(
          "button",
          { class: "btn sm", type: "button", onclick: () => hd.flagAction(rx.id, f, o) },
          o === rx.generic ? `Yes, ${o}` : `Change to ${o}`,
        ),
      );
  } else if (f.kind === "missing_field") {
    chip.append(
      h(
        "button",
        {
          class: "btn sm",
          type: "button",
          onclick: () =>
            hd.startEdit(
              rx.id,
              f.field === "duration" ? "duration" : f.field === "frequency" ? "pattern" : "dose",
            ),
        },
        "Add",
      ),
    );
    chip.append(
      h(
        "button",
        { class: "btn sm ghost", type: "button", onclick: () => hd.flagAction(rx.id, f, "as directed") },
        "As directed",
      ),
    );
  } else if (f.kind === "not_in_formulary") {
    for (const o of f.options)
      chip.append(
        h(
          "button",
          { class: "btn sm", type: "button", onclick: () => hd.flagAction(rx.id, f, o) },
          `Did you say ${o}?`,
        ),
      );
    chip.append(
      h(
        "button",
        { class: "btn sm ghost", type: "button", onclick: () => hd.flagAction(rx.id, f, "keep") },
        "Keep as said",
      ),
    );
  } else if (f.kind === "allergy") {
    chip.append(
      h(
        "button",
        {
          class: "btn sm danger",
          type: "button",
          "aria-label": `Remove ${rxDisplayName(rx)}`,
          onclick: () => hd.deleteItem("rx", rx.id),
        },
        "Remove",
      ),
    );
    chip.append(
      h(
        "button",
        { class: "btn sm ghost", type: "button", onclick: () => hd.flagAction(rx.id, f, "override") },
        "Override",
      ),
    );
  } else if (f.kind === "duplicate") {
    chip.append(
      h(
        "button",
        { class: "btn sm", type: "button", onclick: () => hd.deleteItem("rx", rx.id) },
        "Remove this row",
      ),
    );
  } else if (f.kind === "low_confidence") {
    chip.append(
      h(
        "button",
        { class: "btn sm", type: "button", onclick: () => hd.startEdit(rx.id, "strength") },
        "Edit",
      ),
    );
    chip.append(
      h(
        "button",
        { class: "btn sm ghost", type: "button", onclick: () => hd.flagAction(rx.id, f, "keep") },
        "It's right",
      ),
    );
  }
  return chip;
}

const CELL_NAMES: Record<string, string> = {
  strength: "Strength",
  dose: "Dose",
  pattern: "When",
  timing: "Food",
  duration: "Duration",
};

function rxCell(
  s: State,
  rx: RxItem,
  field: string,
  display: string,
  hd: Handlers,
  current: string,
): HTMLElement {
  if (s.ui.editing?.id === rx.id && s.ui.editing.field === field && !s.locked) {
    return h(
      "td",
      { class: "editing" },
      editInput(current, (v, next) => {
        hd.editRx(rx.id, field, v);
        // Saving re-draws the table, which swallows a click on another cell: open that cell here
        // (BUG-122).
        const [id, nextField] = next?.dataset["cell"]?.split("|") ?? [];
        if (id && nextField) hd.startEdit(id, nextField);
      }),
    );
  }
  const missing = rx.flags.some(
    (f) =>
      f.kind === "missing_field" && (f.field === field || (field === "pattern" && f.field === "frequency")),
  );
  return h(
    "td",
    {
      class: `${missing ? "missing" : ""} ${field === "pattern" || field === "strength" || field === "duration" ? "nowrap" : ""}`,
    },
    s.locked
      ? display
      : h(
          "button",
          {
            class: "cell-btn",
            type: "button",
            "data-cell": `${rx.id}|${field}`,
            title: "Click to edit (type or dictate)",
            // An empty cell shows "—": the name says what it is and that it is empty (BUG-059).
            "aria-label": `${CELL_NAMES[field] ?? field} for ${rxDisplayName(rx)}: ${display === "—" ? "empty" : display}. Edit`,
            onclick: () => hd.startEdit(rx.id, field),
          },
          display,
        ),
  );
}

export function rxTable(s: State, hd: Handlers, opts: { compact?: boolean } = {}): HTMLElement {
  const rows = s.note.plan.rx;
  if (!rows.length)
    return h(
      "p",
      { class: "faint empty-line" },
      "No medicines yet. Dictate them like: “Paracetamol 650 one tablet twice daily after food for 5 days.”",
    );
  return h(
    "div",
    { class: "table-scroll" },
    h(
      "table",
      { class: "data rx-table" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          ["#", "Medicine", "Strength", "Dose", "When (M-A-N)", "Food", "Duration", "Read back", ""].map(
            (t) => h("th", { scope: "col" }, t),
          ),
        ),
      ),
      h(
        "tbody",
        {},
        rows.flatMap((rx, i) => {
          const red = rx.flags.some((f) => f.severity === "red");
          const amber = rx.flags.length > 0;
          const tr = h(
            "tr",
            {
              class: `${red ? "flag-red" : amber ? "flag-amber" : ""} ${draftClass(s, rx.provenance)} ${s.ui.readingId === rx.id ? "reading" : ""} ${s.ui.highlight.has(rx.id) ? "new-item" : ""}`,
              "data-rx": rx.id,
            },
            h("td", { class: "num" }, i + 1),
            h(
              "td",
              { class: "med" },
              h("span", { class: "form" }, formAbbrev(rx.form)),
              " ",
              h("strong", {}, rxDisplayName(rx)),
              rx.brand ? h("span", { class: "brand" }, ` (${rx.brand})`) : null,
              rx.instructions ? h("div", { class: "faint small" }, rx.instructions) : null,
              opts.compact ? null : tag(s, rx.provenance),
            ),
            rxCell(s, rx, "strength", rx.strength ?? "—", hd, rx.strength ?? ""),
            rxCell(s, rx, "dose", rx.dose ?? "—", hd, rx.dose ?? ""),
            rxCell(s, rx, "pattern", frequencyLabel(rx), hd, rx.pattern ?? rx.frequency ?? ""),
            rxCell(
              s,
              rx,
              "timing",
              timingLabel(rx.timing),
              hd,
              timingLabel(rx.timing) === "—" ? "" : timingLabel(rx.timing),
            ),
            rxCell(
              s,
              rx,
              "duration",
              durationLabel(rx),
              hd,
              rx.durationValue != null ? amountText(rx.durationValue, rx.durationUnit) : "",
            ),
            h(
              "td",
              {},
              rx.readBack === "confirmed"
                ? h("span", { class: "chip verified" }, icon("check"), "Yes")
                : rx.readBack === "skipped"
                  ? h("span", { class: "chip warn" }, "Skipped")
                  : h("span", { class: "chip" }, "Pending"),
            ),
            h("td", {}, s.locked ? null : delBtn(rxDisplayName(rx), () => hd.deleteItem("rx", rx.id))),
          );
          const flagsRow =
            rx.flags.length && !s.locked
              ? h(
                  "tr",
                  { class: `flags-row ${red ? "flag-red" : "flag-amber"}` },
                  h("td", {}),
                  h(
                    "td",
                    { colspan: 8 },
                    h(
                      "div",
                      { class: "flags" },
                      rx.flags.map((f) => flagChip(rx, f, hd)),
                    ),
                  ),
                )
              : null;
          return [tr, flagsRow].filter(Boolean) as HTMLElement[];
        }),
      ),
    ),
  );
}

export function renderPlan(el: HTMLElement, s: State, hd: Handlers): void {
  const p = s.note.plan;
  const list = <T extends { id: string; provenance: string }>(
    title: string,
    ic: Parameters<typeof icon>[0],
    items: T[],
    label: (x: T) => string,
    section: string,
    empty: string,
  ) =>
    h(
      "section",
      { class: "plan-sec" },
      h("h3", {}, icon(ic), title, items.length ? h("span", { class: "count" }, items.length) : null),
      items.length
        ? h(
            "ul",
            { class: "bullets" },
            items.map((x) =>
              h(
                "li",
                {
                  class: `${draftClass(s, x.provenance)} ${s.ui.highlight.has(x.id) ? "new-item" : ""}`,
                },
                label(x),
                " ",
                tag(s, x.provenance),
                s.locked ? null : delBtn(label(x), () => hd.deleteItem(section, x.id)),
              ),
            ),
          )
        : h("p", { class: "faint small" }, empty),
    );
  replace(
    el,
    p.rx.length
      ? h(
          "p",
          { class: "rx-note" },
          icon("pill"),
          ` ${p.rx.length} medicine(s) filed in the Prescription tab. `,
          h(
            "button",
            { class: "linklike", type: "button", onclick: () => hd.goto("review") },
            "Open Prescription",
          ),
        )
      : null,
    h(
      "div",
      { class: "plan-grid" },
      list(
        "Investigations",
        "flask",
        p.investigations,
        (x) =>
          `${x.name}${x.urgency === "urgent" ? " — URGENT" : ""}${x.specifics ? ` (${x.specifics})` : ""}`,
        "investigations",
        "Say e.g. “Get CBC and chest X-ray”.",
      ),
      list(
        "Nursing orders",
        "syringe",
        p.nursing,
        (x) => x.details,
        "nursing",
        "Say e.g. “Give injection diclofenac 75 IM stat”.",
      ),
      list(
        "Advice",
        "info",
        p.advice,
        (x) => x.text,
        "advice",
        "Say e.g. “Warm saline gargles, plenty of fluids”.",
      ),
      h(
        "section",
        { class: "plan-sec" },
        h("h3", {}, icon("calendar"), "Follow-up & referral"),
        p.followUp
          ? h(
              "ul",
              { class: "bullets" },
              h(
                "li",
                { class: draftClass(s, p.followUp.provenance) },
                p.followUp.afterValue != null
                  ? `Review after ${amountText(p.followUp.afterValue, p.followUp.afterUnit)}`
                  : "Review",
                p.followUp.condition ? ` · ${p.followUp.condition}` : "",
                " ",
                s.locked ? null : delBtn("follow-up", () => hd.deleteItem("followUp", p.followUp!.id)),
              ),
            )
          : h("p", { class: "faint small" }, "Say e.g. “Review after 5 days”."),
        p.referral
          ? h(
              "p",
              {},
              `Refer to ${p.referral.to}${p.referral.reason ? ` — ${p.referral.reason}` : ""}`,
              " ",
              s.locked ? null : delBtn("referral", () => hd.deleteItem("referral", p.referral!.id)),
            )
          : null,
      ),
    ),
  );
}

export function renderRx(el: HTMLElement, s: State, hd: Handlers): void {
  replace(
    el,
    h(
      "section",
      { class: "plan-sec rx" },
      h(
        "h3",
        {},
        icon("pill"),
        "Prescription (Rx)",
        s.note.plan.rx.length ? h("span", { class: "count" }, s.note.plan.rx.length) : null,
      ),
      rxTable(s, hd),
    ),
  );
}

export function renderReadBack(el: HTMLElement, s: State, hd: Handlers): void {
  if (s.locked) {
    replace(el);
    return;
  }
  const pending = s.note.plan.rx.filter((r) => r.readBack !== "confirmed").length;
  const reading = s.note.plan.rx.find((r) => r.id === s.ui.readingId);
  replace(
    el,
    h(
      "div",
      { class: `readback ${reading ? "active" : ""}` },
      reading
        ? [
            h("p", { class: "eyebrow" }, icon("volume"), " Reading back — say “yes” / “haan” or “no”"),
            h("p", { class: "readback-text" }, s.ui.readText ?? ""),
            h(
              "div",
              { class: "row" },
              h(
                "button",
                { class: "btn verified lg", type: "button", onclick: () => hd.answer("yes") },
                icon("check"),
                "Correct",
              ),
              h(
                "button",
                { class: "btn lg", type: "button", onclick: () => hd.answer("no") },
                icon("pencil"),
                "Change",
              ),
            ),
          ]
        : h(
            "div",
            { class: "row between" },
            h(
              "p",
              {},
              s.note.plan.rx.length
                ? pending
                  ? `${pending} medicine(s) not read back yet. Each one is read aloud for your “yes”.`
                  : "All medicines read back and confirmed."
                : "No medicines to read back.",
            ),
            h(
              "div",
              { class: "row" },
              pending
                ? h(
                    "button",
                    { class: "btn primary", type: "button", onclick: () => hd.readBack() },
                    icon("volume"),
                    "Read back (Dictora read back)",
                  )
                : null,
              pending
                ? h(
                    "button",
                    { class: "btn ghost sm", type: "button", onclick: () => hd.skipReadBack() },
                    "Skip (logged)",
                  )
                : null,
            ),
          ),
    ),
  );
}

export function renderReview(el: HTMLElement, confirmEl: HTMLElement, s: State, hd: Handlers): void {
  const n = s.note;
  const v = n.findings.vitals;
  const vit = VITALS.map((x) => [x.label, vitalsValue(v, x.key), x.unit] as const).filter(([, val]) => val);
  const sec = (title: string, stage: Stage, body: (HTMLElement | string | null)[] | HTMLElement | string) =>
    h(
      "section",
      { class: "review-sec" },
      h(
        "div",
        { class: "row between" },
        h("h3", {}, title),
        s.locked
          ? null
          : h(
              "button",
              { class: "btn sm ghost", type: "button", onclick: () => hd.goto(stage) },
              icon("pencil"),
              "Edit",
            ),
      ),
      body,
    );
  replace(
    el,
    sec(
      "Patient",
      "consent",
      h(
        "p",
        {},
        `${s.patient.name} · ${s.patient.ageYears ?? "—"} y · ${sexLabel(s.patient.sex)} · ${s.patient.mrn} · Token ${s.visit.tokenNo} · ${languageName(s.patient.preferredLanguage)}`,
        s.visit.consent?.given
          ? h("span", { class: "chip verified" }, "Consent ✓")
          : h("span", { class: "chip warn" }, "No consent"),
      ),
    ),
    sec("History (C/O)", "talk", [
      n.chiefComplaint ? h("p", {}, h("strong", {}, n.chiefComplaint)) : null,
      n.qa.length
        ? h(
            "ul",
            { class: "plain qa-compact" },
            n.qa.map((q) => h("li", {}, h("b", {}, "Q "), q.question, " — ", h("b", {}, "A "), q.answer)),
          )
        : h("p", { class: "faint" }, "No history recorded."),
    ]),
    sec("Examination (O/E)", "diagnose", [
      vit.length
        ? h(
            "p",
            { class: "num" },
            vit.map(([l, val, u]) => `${l} ${val}${u && l !== "Temp" ? " " + u : ""}`).join(" · "),
          )
        : null,
      n.findings.exam.length
        ? h("p", {}, n.findings.exam.map((e) => e.finding).join("; "))
        : h("p", { class: "faint" }, "No findings recorded."),
    ]),
    sec(
      "Diagnosis",
      "diagnose",
      n.diagnosis.length
        ? h(
            "p",
            {},
            n.diagnosis
              .map((d) =>
                d.kind === "rule_out" ? `R/O ${d.text}` : d.kind === "differential" ? `DD ${d.text}` : d.text,
              )
              .join("; "),
          )
        : h("p", { class: "faint" }, "No diagnosis recorded."),
    ),
    sec("Tests · Nursing · Advice · Follow-up", "plan", [
      n.plan.investigations.length
        ? h("p", {}, icon("flask"), " ", n.plan.investigations.map((i) => i.name).join(" · "))
        : null,
      n.plan.nursing.length
        ? h("p", {}, icon("syringe"), " ", n.plan.nursing.map((i) => i.details).join(" · "))
        : null,
      n.plan.advice.length
        ? h("p", {}, icon("info"), " ", n.plan.advice.map((i) => i.text).join(" · "))
        : null,
      n.plan.followUp
        ? h(
            "p",
            {},
            icon("calendar"),
            " ",
            n.plan.followUp.afterValue != null
              ? `Review after ${amountText(n.plan.followUp.afterValue, n.plan.followUp.afterUnit)}`
              : "Review",
            n.plan.followUp.condition ? ` · ${n.plan.followUp.condition}` : "",
          )
        : null,
    ]),
  );
  if (s.locked) {
    replace(
      confirmEl,
      h(
        "p",
        { class: "chip verified big-chip" },
        icon("checkCircle"),
        `Confirmed by doctor${s.visit.durationSeconds ? ` · ${fmtDurationLong(s.visit.durationSeconds)}` : ""}`,
      ),
      h(
        "button",
        { class: "btn primary lg", type: "button", onclick: () => hd.goto("done") },
        icon("send"),
        "Send to patient",
      ),
    );
    return;
  }
  const blocking = blockingIssues(n);
  replace(
    confirmEl,
    blocking.length
      ? h(
          "div",
          { class: "blocking" },
          h("p", { class: "eyebrow" }, `Needs your check before confirming (${blocking.length})`),
          h(
            "ul",
            { class: "plain" },
            blocking.map((b) =>
              h(
                "li",
                {},
                h(
                  "button",
                  {
                    class: "linklike",
                    type: "button",
                    onclick: () =>
                      b.kind === "readback_pending"
                        ? hd.readBack()
                        : b.kind === "empty_note"
                          ? hd.goto("diagnose")
                          : document
                              .querySelector(`[data-rx="${b.itemId}"]`)
                              ?.scrollIntoView({ block: "center", behavior: "smooth" }),
                  },
                  icon(b.kind === "allergy" ? "octagon" : "alert"),
                  " ",
                  b.message,
                ),
              ),
            ),
          ),
        )
      : null,
    h(
      "button",
      { class: "btn verified xl", type: "button", onclick: () => hd.confirm() },
      icon("checkCircle"),
      "Confirm prescription  (say “Dictora confirm” · Ctrl+Enter)",
    ),
  );
}

// The Send step is rebuilt on every store update (the message loading, a send). The phone input
// lives across those renders, so what the doctor is typing is not reset and keeps focus (BUG-027).
let phoneInput: { visitId: string; el: HTMLInputElement } | null = null;
function sendPhoneInput(s: State): HTMLInputElement {
  if (phoneInput?.visitId !== s.visit.id)
    phoneInput = {
      visitId: s.visit.id,
      el: h("input", {
        id: "send-phone",
        class: "text phone-input",
        type: "tel",
        inputmode: "numeric",
        autocomplete: "off",
        maxlength: 14,
        placeholder: "10-digit mobile",
        value: s.patient.phone ?? "",
        "aria-describedby": "send-hint",
      }),
    };
  return phoneInput.el;
}

export function renderDone(el: HTMLElement, s: State, hd: Handlers, qrDataUrl: string | null): void {
  const lang = s.patient.preferredLanguage;
  const hasNursing = s.note.plan.nursing.length > 0;
  const hasTests = s.note.plan.investigations.length > 0;
  const phone = sendPhoneInput(s);
  const typing = document.activeElement === phone;
  const caret = [phone.selectionStart, phone.selectionEnd] as const;
  const send = (channel: "whatsapp" | "sms" | "copy") => hd.send(channel, phone.value);
  replace(
    el,
    h(
      "div",
      { class: "done-head" },
      h(
        "p",
        { class: "chip verified big-chip" },
        icon("checkCircle"),
        `Prescription confirmed${s.visit.durationSeconds ? ` · ${fmtDurationLong(s.visit.durationSeconds)}` : ""}`,
      ),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "btn", type: "button", onclick: () => hd.print("rx") },
          icon("printer"),
          "Print prescription",
        ),
        hasTests
          ? h(
              "button",
              { class: "btn", type: "button", onclick: () => hd.print("lab") },
              icon("flask"),
              "Print lab slip",
            )
          : null,
        hasNursing
          ? h("a", { class: "btn", href: "/nursing/" }, icon("syringe"), "Sent to nurse board ✓")
          : null,
        h("a", { class: "btn", href: "/pharmacy/" }, icon("pill"), "Pharmacy view"),
      ),
    ),
    h(
      "section",
      { class: "send-card", "aria-labelledby": "h-send" },
      h("h2", { id: "h-send" }, icon("send"), " Send prescription to the patient"),
      h(
        "p",
        { class: "muted", id: "send-hint" },
        `The message is in ${languageName(lang)} with the medicine schedule in English, and a link to hear it again.`,
      ),
      h(
        "div",
        { class: "row send-row" },
        h("label", { for: "send-phone", class: "send-label" }, "Patient mobile"),
        h("span", { class: "phone-prefix" }, "+91"),
        phone,
        h(
          "button",
          { class: "btn primary lg", type: "button", onclick: () => send("whatsapp") },
          icon("send"),
          "Send on WhatsApp",
        ),
        h("button", { class: "btn lg", type: "button", onclick: () => send("sms") }, "Send SMS"),
        h("button", { class: "btn ghost", type: "button", onclick: () => send("copy") }, "Copy message"),
      ),
      s.ui.sent ? h("p", { class: "chip verified" }, icon("check"), s.ui.sent) : null,
      h(
        "details",
        { class: "message-preview" },
        h("summary", {}, "Message preview"),
        h("pre", { lang: lang.slice(0, 2) }, s.ui.message ?? "Preparing the message…"),
      ),
    ),
    h(
      "section",
      { class: "instructions-card" },
      h(
        "div",
        { class: "row between" },
        h("h2", {}, `Patient instructions · ${nativeName(lang)}`),
        h(
          "button",
          { class: "btn primary", type: "button", id: "play-btn", onclick: () => hd.play(lang) },
          icon("play"),
          "Play for patient",
        ),
      ),
      !s.ui.instructions && s.ui.instructionsError
        ? h(
            "p",
            { class: "instructions-text", role: "alert" },
            `${s.ui.instructionsError} `,
            h("button", { class: "btn", type: "button", onclick: () => hd.retryInstructions(lang) }, "Retry"),
          )
        : h(
            "p",
            { class: "instructions-text", lang: lang.slice(0, 2) },
            s.ui.instructions?.text ?? "Preparing instructions…",
          ),
      h(
        "div",
        { class: "row take-home" },
        qrDataUrl
          ? h("img", { src: qrDataUrl, alt: "QR code: take-home instructions", width: 132, height: 132 })
          : null,
        h(
          "div",
          {},
          h(
            "p",
            {},
            h("strong", {}, "Take-home: "),
            "the patient scans to hear the instructions again at home.",
          ),
          s.ui.shareUrl
            ? h("a", { href: s.ui.shareUrl, target: "_blank", rel: "noopener" }, s.ui.shareUrl)
            : null,
          s.ui.shareUrl && linkIsLocal(s.ui.shareUrl)
            ? h(
                "p",
                { class: "chip warn" },
                "This QR only works on this computer. Open Dictora by its network address (or set PUBLIC_URL) so a phone can scan it.",
              )
            : null,
        ),
      ),
    ),
    h(
      "div",
      { class: "row end" },
      h(
        "button",
        { class: "btn primary lg", type: "button", onclick: () => hd.nextPatient() },
        "Next patient",
        icon("right"),
      ),
    ),
  );
  if (typing) {
    phone.focus({ preventScroll: true });
    phone.setSelectionRange(caret[0], caret[1]);
  }
}
