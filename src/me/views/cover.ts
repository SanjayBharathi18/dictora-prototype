import { h, icon, replace } from "../../lib/dom.ts";
import { sourceChip } from "../../lib/label-chip.ts";
import { toast } from "../../lib/toast.ts";

import { coverQuery, procedureChoice } from "../../../shared/cover/page.ts";
import type { CoverResult, CoverStart } from "../../../shared/schemas/cover.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText, isCancel } from "../errors.ts";
import { routeHref } from "../router.ts";
import { answerParts, verdict } from "./cover-answer.ts";
import { coverCard } from "./cover-card.ts";
import { coverListen, onCover, statusLine, type Status } from "./cover-voice.ts";
import { choiceRow, contextRow, openSheet } from "./nearby-cards.ts";

/**
 * `#/cover`: whether PM-JAY may cover an operation at a hospital, for her or for family. The
 * question is three rows of one card (the operation, found in her record when a doctor named it; the
 * hospital; her card), each opening a sheet where it is picked by tap or by voice, with its state on
 * screen. Then the answer: "Indicative only; the scheme decides" over its headline and source,
 * Play, the four sourced answers as rows that open (with the papers usually asked for and the implant caps
 * where they belong), and the hand-off to the Arogya Mitra desk with a draft request to print or copy.
 * The picks live in the URL, so a language change draws the same answer in the new language. Nothing she
 * says is kept: her words go to the parse route once, and only a card she confirms is saved.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, lang } = ctx;
  // P3's own keys go through `tr`; `src/me/views/cover.test.ts` checks them against the p3 dictionary.
  const tr = t;
  const tag = lang.slice(0, 2);
  const base = `/me/patients/${encodeURIComponent(ctx.patient.patientId)}/cover`;
  const start = await ctx.api<CoverStart>("GET", `${base}/start?lang=${encodeURIComponent(lang)}`);
  const wanted = ctx.params["hospital"] ?? start.defaultHospitalId ?? "";
  const hospitalId = start.hospitals.some((o) => o.id === wanted) ? wanted : "";
  const asked = ctx.params["procedure"] ?? "";
  const res = await ctx.api<CoverResult>(
    "GET",
    `${base}?${coverQuery({ hospital: hospitalId, procedure: asked, lang })}`,
  );
  if (!onCover()) return;

  const root = h("div", { class: "sv cov" });
  /** Draws the page again with these picks (`play`: and say the answer). */
  const go = (next: { hospital?: string; procedure?: string; play?: boolean } = {}) =>
    ctx.go("cover", {
      hospital: next.hospital ?? hospitalId,
      procedure: next.procedure ?? asked,
      ...(next.play ? { play: "1" } : {}),
    });
  const guard = (fn: () => Promise<unknown>) => () =>
    void fn().catch((err: unknown) => {
      if (!isCancel(err)) toast(errorText(err, t), { tone: "danger" });
    });
  // ---- Voice: say the question, then listen once in her language (never both at once, code rule 7).
  const listen = coverListen(ctx);

  // ---- The hospital: picked in a list, or yes/no for each one by voice.
  const picked = start.hospitals.find((o) => o.id === hospitalId) ?? null;
  const hospitalByVoice = async (st: Status): Promise<string | null> => {
    for (const o of start.hospitals) {
      const r = await ctx.askYesNo(tr("p3.hospital.ask", { hospital: o.name }), {
        title: tr("p3.hospital.title"),
      });
      if (r.answer === "yes") return o.id;
      if (r.answer === null) return null;
    }
    st.say(tr("p3.hospital.none"));
    return null;
  };
  const kindOf = (o: CoverStart["hospitals"][number]) =>
    [tr(o.ownership === "public" ? "p3.hospital.public" : "p3.hospital.private"), o.city]
      .filter(Boolean)
      .join(", ");
  const hospitalSheet = () => {
    const st = statusLine();
    const sheet = openSheet(
      root,
      { title: tr("p3.hospital.title"), close: t("me.close") },
      h(
        "div",
        { class: "sv-choices", role: "group", "aria-label": tr("p3.hospital.pick") },
        start.hospitals.map((o) =>
          choiceRow(o.name, kindOf(o), o.id === hospitalId, () => {
            sheet.close();
            if (o.id !== hospitalId) go({ hospital: o.id });
          }),
        ),
      ),
      start.hospitals.some((o) => o.demo) ? h("p", { class: "src" }, icon("info"), tr("p3.say.demo")) : null,
      h(
        "button",
        {
          class: "btn block",
          type: "button",
          onclick: guard(async () => {
            const id = await hospitalByVoice(st);
            if (!id) return;
            sheet.close();
            go({ hospital: id });
          }),
        },
        icon("mic"),
        tr("p3.hospital.byVoice"),
      ),
      st.el,
    );
  };

  // ---- The operation: found in her record, one row for each one Dictora knows, said, or typed.
  const procedureByVoice = async (st: Status): Promise<string | null> => {
    const words = await listen(tr("p3.proc.prompt"), st);
    return words ? procedureChoice(words) : null;
  };
  const planned = start.planned;
  const operationSheet = () => {
    const st = statusLine();
    const typed = h("input", {
      id: "p3-proc-typed",
      class: "sv-input",
      type: "text",
      name: "procedure",
      maxlength: 200,
      autocomplete: "off",
      value: res.status === "unknown_procedure" ? (res.asked ?? "") : "",
    });
    const typedForm = h(
      "form",
      { class: "cov-type", novalidate: true },
      h("label", { for: "p3-proc-typed" }, tr("p3.proc.other")),
      h(
        "div",
        { class: "cov-type-row" },
        typed,
        h("button", { class: "btn", type: "submit" }, tr("p3.proc.go")),
      ),
    );
    const sheet = openSheet(
      root,
      { title: tr("p3.proc.title"), close: t("me.close") },
      planned
        ? h(
            "figure",
            { class: "sv-found" },
            h("figcaption", {}, tr("p3.proc.found", { procedure: planned.name })),
            // The doctor's words as written, and who confirmed them.
            h("blockquote", { class: "mono", lang: "en" }, planned.sourceText),
            sourceChip(planned.label),
          )
        : null,
      h(
        "div",
        { class: "sv-choices", role: "group", "aria-label": tr("p3.proc.title") },
        start.procedures.map((p) =>
          choiceRow(p.name, null, res.procedure?.id === p.id, () => {
            sheet.close();
            if (res.procedure?.id !== p.id) go({ procedure: p.id });
          }),
        ),
      ),
      h(
        "button",
        {
          class: "btn block",
          type: "button",
          onclick: guard(async () => {
            const choice = await procedureByVoice(st);
            if (!choice) return;
            sheet.close();
            go({ procedure: choice });
          }),
        },
        icon("mic"),
        tr("p3.proc.say"),
      ),
      st.el,
      typedForm,
    );
    typedForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const choice = procedureChoice(typed.value);
      if (!choice) return typed.focus();
      sheet.close();
      go({ procedure: choice });
    });
  };

  // ---- Her card: saved only after her yes, said or tapped.
  const card = coverCard({ ctx, base, start, guard, go: () => go(), listen, root });

  // ---- The question: three rows of one card.
  const recordLabel = planned && res.procedure?.id === planned.procedureId ? planned.label : null;
  const operationRow = contextRow(
    "stethoscope",
    tr("p3.proc.title"),
    res.procedure?.name ?? (res.status === "unknown_procedure" && res.asked ? res.asked : tr("p3.proc.pick")),
    operationSheet,
    recordLabel ? sourceChip(recordLabel) : null,
  );
  const hospitalRow = contextRow(
    "mapPin",
    tr("p3.hospital.title"),
    picked?.name ?? tr("p3.hospital.pick"),
    hospitalSheet,
    picked ? h("span", {}, kindOf(picked)) : null,
  );

  // ---- Talk me through it: each missing step by voice, then the answer, said.
  const talkStatus = statusLine();
  const talk = async () => {
    const hospital = hospitalId || (await hospitalByVoice(talkStatus));
    if (!hospital) return;
    const procedure =
      res.status === "ok" && res.procedure ? asked || res.procedure.id : await procedureByVoice(talkStatus);
    if (!procedure) return;
    if (!start.card) await card.byVoice(talkStatus);
    go({ hospital, procedure, play: true });
  };
  // A step still open: talking it through is the screen's one main action. Once all are picked, Play is, and
  // each row's sheet keeps its own voice (her card: "Say which card").
  const open = !hospitalId || res.status !== "ok";

  // ---- The answer: Play says it in her language (fixed phrases, numbers as variables).
  const playNote = h("p", { class: "sv-status", role: "status" });
  const play = h("button", { class: open ? "btn lg block" : "btn primary lg block", type: "button" });
  // While it speaks the button shows pause, and a tap pauses or resumes it, as every play button on the site
  // does (src/voice/speak.ts).
  replace(play, [icon("play"), tr("p3.answer.play")]);
  const playAnswer = async () => {
    replace(playNote, t("me.speaking"));
    const r = await ctx.speak(res.say.join(" "));
    if (!playNote.isConnected) return;
    replace(playNote, r.blocked ? t("me.soundBlocked") : !r.spoken && !r.stopped ? t("me.noVoice") : "");
  };
  play.addEventListener("click", () => void playAnswer());

  replace(
    root,
    h("header", { class: "sv-head" }, h("h1", {}, t("me.tile.cover"))),
    h("div", { class: "sv-rows", "data-step": "question" }, operationRow, hospitalRow, card.row),
    open
      ? h(
          "div",
          { class: "cov-talk" },
          h(
            "button",
            { class: "btn primary lg block", type: "button", onclick: guard(talk) },
            icon("mic"),
            tr("p3.talk"),
          ),
          talkStatus.el,
        )
      : null,
    h(
      "section",
      {
        class: "sv-card cov-verdict",
        "data-step": "answer",
        "data-status": res.status,
        lang: tag,
        "aria-labelledby": "p3-verdict",
      },
      verdict(res, tr, "p3-verdict"),
      play,
      playNote,
    ),
    answerParts(res, t, guard, root),
  );
  replace(ctx.el, root);

  if (ctx.params["play"] === "1") {
    const rest = { ...ctx.params };
    delete rest["play"];
    history.replaceState(null, "", routeHref("cover", rest));
    void playAnswer();
  }
}
