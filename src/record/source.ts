import { ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { LABEL_ICON } from "../lib/label-chip.ts";
import { extractLineText, rxText, vitalsText } from "../../shared/record/chunks.ts";
import { labelDate } from "../../shared/record/provenance.ts";
import { holdsQuote } from "../../shared/record/share-ui.ts";
import type { SharedItem, SharedVisit } from "../../shared/schemas/record.ts";
import type { SourceKey } from "../../shared/schemas/platform.ts";
import type { FollowUp } from "../../shared/schemas/note.ts";
import type { Access } from "./access.ts";

/** What a source button opens: a brief line, a citation, a passage or a timeline entry. */
export type SourceRef = {
  label: string;
  sourceKey: string;
  quote: string | null;
  visitId: string | null;
  itemId: string | null;
  chunkId?: string | null;
};

/** Each label's tone: green for a doctor's confirmation, violet for what AI read, amber for a guest's note. */
const TONE: Record<SourceKey, string> = {
  doctor_confirmed: "verified",
  transcript: "info",
  patient_recording: "ai",
  ai_read_upload: "ai",
  abha_demo: "info",
  guest_note: "warn",
};

const keyOf = (sourceKey: string): SourceKey => (sourceKey in TONE ? (sourceKey as SourceKey) : "transcript");

/**
 * Where an item comes from, in the one look it has on this page: the label's icon in its tone, then the
 * label. Nothing AI-read or patient-recorded looks doctor-confirmed.
 */
export function provenance(sourceKey: string, text: string): HTMLElement {
  const key = keyOf(sourceKey);
  return h("span", { class: "src", "data-tone": TONE[key] }, icon(LABEL_ICON[key]), h("span", {}, text));
}

/** The provenance as a button that opens the source; `text` replaces the label (an "also in" line). */
export function sourceButton(ref: SourceRef, open: OpenSource, text = ref.label): HTMLButtonElement {
  const key = keyOf(ref.sourceKey);
  return h(
    "button",
    {
      type: "button",
      class: "src rec-src",
      "data-tone": TONE[key],
      title: ref.quote ? `“${ref.quote}”` : "Open the source",
      onclick: () => void open(ref),
    },
    icon(LABEL_ICON[key]),
    h("span", {}, h("span", { class: "visually-hidden" }, "Source: "), text),
    icon("chevron"),
  );
}

type Line = { text: string; said?: string | null };

/** A titled list; lines that hold the quote are marked. Nothing when the list is empty. */
function block(title: string, lines: Line[], quote: string | null): HTMLElement | null {
  if (!lines.length) return null;
  return h(
    "section",
    { class: "rec-block" },
    h("h4", {}, title),
    h(
      "ul",
      {},
      lines.map((l) => {
        const hit = holdsQuote(l.text, quote) || holdsQuote(l.said, quote);
        const said = l.said && l.said.trim() !== l.text.trim() ? l.said : null;
        return h(
          "li",
          {},
          hit ? h("mark", {}, l.text) : l.text,
          said ? h("span", { class: "rec-said" }, `Said: “${said}”`) : null,
        );
      }),
    ),
  );
}

function followUpText(f: FollowUp): string {
  const after = f.afterValue != null && f.afterUnit ? `After ${f.afterValue} ${f.afterUnit}` : null;
  return [after, f.condition].filter(Boolean).join(", ") || f.sourceText;
}

const demoBadge = (demo: boolean) =>
  demo ? h("span", { class: "badge", title: "Fictional patient and data" }, "Demo data") : null;

/** One visit as its doctor confirmed it, then the conversation (English, with the words as said). */
function visitView(v: SharedVisit, quote: string | null): (HTMLElement | null)[] {
  const n = v.findings;
  const vitals = vitalsText(n.vitals);
  const m = v.mentioned;
  const lines = v.transcript.map((l) => {
    const english = l.english?.trim() || l.text;
    const hit = holdsQuote(english, quote) || holdsQuote(l.text, quote);
    const said = l.english && l.english.trim() !== l.text.trim() ? l.text : null;
    // A companion by their relation when it was heard ("Father").
    const who =
      l.speaker === "doctor"
        ? "Doctor"
        : l.speaker === "patient"
          ? "Patient"
          : l.speaker === "companion"
            ? (l.label ?? "Companion")
            : l.speaker;
    return {
      hit,
      el: h(
        "li",
        {},
        h("strong", {}, `${who}: `),
        hit ? h("mark", {}, english) : english,
        said ? h("span", { class: "rec-said", lang: l.lang.slice(0, 2) }, `Said: ${said}`) : null,
      ),
    };
  });
  const transcript = h(
    "details",
    { class: "rec-transcript" },
    h(
      "summary",
      {},
      `What was said (${lines.length} ${lines.length === 1 ? "line" : "lines"})`,
      provenance(v.transcriptLabel.key, v.transcriptLabel.text),
    ),
    h(
      "ul",
      {},
      lines.map((l) => l.el),
    ),
  );
  transcript.open = lines.some((l) => l.hit);
  return [
    h(
      "div",
      { class: "rec-source-head" },
      h("h3", {}, `Visit on ${labelDate(v.date)}`),
      h(
        "p",
        { class: "muted" },
        [v.hospital, v.department, v.doctor, v.specialty].filter(Boolean).join(", "),
      ),
      h("p", { class: "row" }, provenance(v.label.key, v.label.text), demoBadge(v.demo)),
    ),
    block("Chief complaint", v.chiefComplaint ? [{ text: v.chiefComplaint }] : [], quote),
    block("Vitals", vitals ? [{ text: vitals }] : [], quote),
    block(
      "Examination",
      n.exam.map((e) => ({ text: `${e.system}: ${e.finding}`, said: e.sourceText })),
      quote,
    ),
    block("Findings", n.notes ? [{ text: n.notes }] : [], quote),
    block(
      "Diagnosis",
      v.diagnosis.map((d) => ({
        text: d.kind === "final" ? d.text : `${d.text} (${d.kind.replace("_", " ")})`,
        said: d.sourceText,
      })),
      quote,
    ),
    block(
      "Medicines",
      v.plan.rx.map((rx) => ({ text: rxText(rx), said: rx.sourceText })),
      quote,
    ),
    block(
      "Tests ordered",
      v.plan.investigations.map((i) => ({
        text: [i.name, i.specifics].filter(Boolean).join(", "),
        said: i.sourceText,
      })),
      quote,
    ),
    block(
      "Advice",
      v.plan.advice.map((a) => ({ text: a.text, said: a.sourceText })),
      quote,
    ),
    block(
      "Referral",
      v.plan.referral
        ? [
            {
              text: `To ${v.plan.referral.to}${v.plan.referral.reason ? `, ${v.plan.referral.reason}` : ""}`,
              said: v.plan.referral.sourceText,
            },
          ]
        : [],
      quote,
    ),
    block(
      "Follow-up",
      v.plan.followUp ? [{ text: followUpText(v.plan.followUp), said: v.plan.followUp.sourceText }] : [],
      quote,
    ),
    block(
      "Mentioned in the visit",
      [
        ...(m.allergies.length ? [{ text: `Allergies: ${m.allergies.join(", ")}` }] : []),
        ...(m.currentMeds.length ? [{ text: `Medicines she was taking: ${m.currentMeds.join(", ")}` }] : []),
        ...(m.chronic.length ? [{ text: `Long-term conditions: ${m.chronic.join(", ")}` }] : []),
      ],
      quote,
    ),
    lines.length ? transcript : null,
  ];
}

/** One record item: its label, text, the lines read from it, and its file. */
function itemView(it: SharedItem, quote: string | null, fileHref: string): (HTMLElement | null)[] {
  const paragraphs = (it.text ?? "").split(/\n+/).filter((p) => p.trim());
  return [
    h(
      "div",
      { class: "rec-source-head" },
      h("h3", {}, it.title),
      h(
        "p",
        { class: "muted" },
        // Who wrote it and when; where it came from is the label's job (it.source is the label's key).
        [it.author, it.date ? labelDate(it.date) : null].filter(Boolean).join(", "),
      ),
      h("p", { class: "row" }, provenance(it.label.key, it.label.text), demoBadge(it.demo)),
    ),
    paragraphs.length
      ? h(
          "div",
          { class: "rec-item-text" },
          paragraphs.map((p) => h("p", {}, holdsQuote(p, quote) ? h("mark", {}, p) : p)),
        )
      : null,
    block(
      it.extractMode === "live" ? "Read by AI from the file, not checked by a doctor" : "Lines in the file",
      (it.extract?.lines ?? []).map((l) => ({ text: extractLineText(l), said: l.sourceText })),
      quote,
    ),
    it.file
      ? h(
          "p",
          {},
          h(
            "a",
            { class: "btn sm", href: fileHref, target: "_blank", rel: "noopener" },
            icon(it.file.inline ? "open" : "download"),
            it.file.inline ? "Open the file" : "Download the file",
          ),
        )
      : null,
  ];
}

const loading = () =>
  h(
    "div",
    { class: "rec-skel", role: "status", "aria-label": "Loading the source" },
    h("span", { class: "skel" }),
    h("span", { class: "skel" }),
    h("span", { class: "skel" }),
  );

/**
 * The source view: a dialog with the label and the quote, then the visit (note and transcript) or
 * the item (text, lines and file) it comes from, with the quoted words marked. Each opening is in her log.
 */
export function createSourceDialog(access: Access) {
  return async function openSource(ref: SourceRef): Promise<void> {
    const content = h("div", { class: "rec-source-body" }, loading());
    const title = `source-${Math.random().toString(36).slice(2, 8)}`;
    const close = h("button", { class: "icon-btn", type: "button", "aria-label": "Close" }, icon("x"));
    const fromFile = ref.chunkId?.endsWith(":file") ?? false;
    const dialog = h(
      "dialog",
      { class: "rec-source", "aria-labelledby": title },
      h(
        "div",
        { class: "dialog-body" },
        h("header", { class: "rec-dialog-head" }, h("h2", { id: title }, "Source"), close),
        // The words that were cited, when there are some; a plain open (a timeline row) goes straight to the source.
        ref.quote || fromFile
          ? h(
              "div",
              { class: "rec-cited" },
              provenance(ref.sourceKey, ref.label),
              ref.quote ? h("blockquote", {}, `“${ref.quote}”`) : null,
              fromFile
                ? h(
                    "p",
                    { class: "small muted" },
                    "From her file at Dictora (allergies and long-term conditions), as of this visit.",
                  )
                : null,
            )
          : null,
        content,
      ),
    );
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    // A click on the backdrop closes it, as Escape does.
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
    document.body.append(dialog);
    dialog.showModal();
    try {
      if (ref.visitId) {
        const v = await access.call<SharedVisit>("GET", `/visits/${encodeURIComponent(ref.visitId)}`);
        replace(content, visitView(v, ref.quote));
      } else if (ref.itemId) {
        const it = await access.call<SharedItem>("GET", `/items/${encodeURIComponent(ref.itemId)}`);
        replace(content, itemView(it, ref.quote, access.href(`/items/${encodeURIComponent(it.id)}/file`)));
      } else replace(content, h("p", { class: "muted" }, "This line has no visit or record item to open."));
    } catch (err) {
      if (err instanceof ApiErr && err.status === 403) return dialog.close();
      replace(
        content,
        h(
          "p",
          { class: "rec-error", role: "alert" },
          err instanceof ApiErr ? `${err.message} ${err.hint}` : "Couldn't open the source.",
        ),
      );
    }
  };
}

export type OpenSource = ReturnType<typeof createSourceDialog>;
