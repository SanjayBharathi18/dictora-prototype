import { ApiErr } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { extractLineText, rxText, vitalsText } from "../../shared/record/chunks.ts";
import { labelDate } from "../../shared/record/provenance.ts";
import { holdsQuote } from "../../shared/record/share-ui.ts";
import type { SharedItem, SharedVisit } from "../../shared/schemas/record.ts";
import type { FollowUp } from "../../shared/schemas/note.ts";
import type { Access } from "./access.ts";

/** What a source button opens: a brief line, a citation or a passage (C19). */
export type SourceRef = {
  label: string;
  sourceKey: string;
  quote: string | null;
  visitId: string | null;
  itemId: string | null;
  chunkId?: string | null;
};

/** The chip of a source label: confirmed, said, read by AI, or a guest's note. */
export function labelChip(sourceKey: string, text: string): HTMLElement {
  const tone =
    sourceKey === "doctor_confirmed"
      ? "verified"
      : sourceKey === "ai_read_upload"
        ? "ai"
        : sourceKey === "guest_note" || sourceKey === "abha_demo"
          ? "warn"
          : "info";
  return h("span", { class: `chip ${tone}` }, text);
}

type Line = { text: string; said?: string | null };

/** A titled list; lines that hold the quote are marked. Nothing when the list is empty. */
function block(title: string, lines: Line[], quote: string | null): HTMLElement | null {
  if (!lines.length) return null;
  return h(
    "section",
    { class: "stack" },
    h("h3", {}, title),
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
          said ? h("span", { class: "small muted" }, ` · said: "${said}"`) : null,
        );
      }),
    ),
  );
}

function followUpText(f: FollowUp): string {
  const after = f.afterValue != null && f.afterUnit ? `After ${f.afterValue} ${f.afterUnit}` : null;
  return [after, f.condition].filter(Boolean).join(", ") || f.sourceText;
}

/** One visit as its doctor confirmed it, then the conversation (English, with the words as said). */
function visitView(v: SharedVisit, quote: string | null): (HTMLElement | null)[] {
  const n = v.findings;
  const vitals = vitalsText(n.vitals);
  const m = v.mentioned;
  const lines = v.transcript.map((l) => {
    const english = l.english?.trim() || l.text;
    const hit = holdsQuote(english, quote) || holdsQuote(l.text, quote);
    const said = l.english && l.english.trim() !== l.text.trim() ? l.text : null;
    const who = l.speaker === "doctor" ? "Doctor" : l.speaker === "patient" ? "Patient" : l.speaker;
    return {
      hit,
      el: h(
        "li",
        {},
        h("strong", {}, `${who}: `),
        hit ? h("mark", {}, english) : english,
        said ? h("span", { class: "muted", lang: l.lang.slice(0, 2) }, ` (said: ${said})`) : null,
      ),
    };
  });
  const transcript = h(
    "details",
    {},
    h("summary", {}, `What was said (${lines.length} lines) · `, v.transcriptLabel.text),
    h(
      "ul",
      {},
      lines.map((l) => l.el),
    ),
  );
  transcript.open = lines.some((l) => l.hit);
  return [
    h(
      "p",
      { class: "row" },
      labelChip(v.label.key, v.label.text),
      v.demo ? h("span", { class: "badge" }, "Demo data") : null,
    ),
    h("p", { class: "muted" }, [v.hospital, v.department, v.doctor, v.specialty].filter(Boolean).join(" · ")),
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
      "p",
      { class: "row" },
      labelChip(it.label.key, it.label.text),
      it.demo ? h("span", { class: "badge" }, "Demo data") : null,
    ),
    h(
      "p",
      { class: "muted" },
      [it.source, it.author, it.date ? labelDate(it.date) : null].filter(Boolean).join(" · "),
    ),
    ...paragraphs.map((p) => h("p", {}, holdsQuote(p, quote) ? h("mark", {}, p) : p)),
    block(
      it.extractMode === "live" ? "Read by AI from the file (not checked by a doctor)" : "Lines in the file",
      (it.extract?.lines ?? []).map((l) => ({ text: extractLineText(l), said: l.sourceText })),
      quote,
    ),
    it.file
      ? h(
          "p",
          {},
          h(
            "a",
            { class: "btn", href: fileHref, target: "_blank", rel: "noopener" },
            icon("file"),
            it.file.inline ? "Open the file" : "Download the file",
          ),
        )
      : null,
  ];
}

/**
 * The source view (R2.3, R3.2): a dialog with the label and the quote, then the visit (note and transcript) or
 * the item (text, lines and file) it comes from, with the quoted words marked. Each opening is in her log.
 */
export function createSourceDialog(access: Access) {
  return async function openSource(ref: SourceRef): Promise<void> {
    const content = h(
      "div",
      { class: "stack" },
      h("p", { class: "muted", role: "status" }, "Loading the source…"),
    );
    const close = h("button", { class: "btn", type: "button" }, icon("x"), "Close");
    const title = `source-${Math.random().toString(36).slice(2, 8)}`;
    const dialog = h(
      "dialog",
      { "aria-labelledby": title },
      h(
        "div",
        { class: "dialog-body" },
        h("div", { class: "row between" }, h("h2", { id: title }, icon("file"), " Source"), close),
        h("p", {}, labelChip(ref.sourceKey, ref.label)),
        ref.quote ? h("blockquote", {}, `"${ref.quote}"`) : null,
        ref.chunkId?.endsWith(":file")
          ? h(
              "p",
              { class: "small muted" },
              "From her file at Dictora (allergies and long-term conditions), as of this visit.",
            )
          : null,
        content,
      ),
    );
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    try {
      if (ref.visitId) {
        const v = await access.call<SharedVisit>("GET", `/visits/${encodeURIComponent(ref.visitId)}`);
        replace(content, h("h3", {}, `Visit · ${labelDate(v.date)}`), visitView(v, ref.quote));
      } else if (ref.itemId) {
        const it = await access.call<SharedItem>("GET", `/items/${encodeURIComponent(ref.itemId)}`);
        replace(
          content,
          h("h3", {}, it.title),
          itemView(it, ref.quote, access.href(`/items/${encodeURIComponent(it.id)}/file`)),
        );
      } else replace(content, h("p", { class: "muted" }, "This line has no visit or record item to open."));
    } catch (err) {
      if (err instanceof ApiErr && err.status === 403) return dialog.close();
      replace(
        content,
        h(
          "p",
          { class: "error-text", role: "alert" },
          err instanceof ApiErr ? `${err.message} ${err.hint}` : "Couldn't open the source.",
        ),
      );
    }
  };
}

export type OpenSource = ReturnType<typeof createSourceDialog>;
