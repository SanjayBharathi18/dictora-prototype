import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { stopSpeaking } from "../../voice/speak.ts";
import { coverQuery, procedureChoice } from "../../../shared/cover/page.ts";
import type { CoverResult, CoverStart } from "../../../shared/schemas/cover.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText, isCancel } from "../errors.ts";
import { routeHref } from "../router.ts";
import { answerParts } from "./cover-answer.ts";
import { coverCard } from "./cover-card.ts";
import { coverListen, statusLine, type Status } from "./cover-voice.ts";
import { LABEL_CHIP } from "./record.ts";

/**
 * `#/cover` (CH-13.R5): whether PM-JAY may cover an operation at a hospital, for her or for family. Four
 * steps, each by voice and by tap (C10) with its state on screen (C11): the hospital, the operation (found in
 * her record when a doctor named it), her card (photo, words, a tap or the demo card, saved only after her
 * yes), and the answer: four sourced answers, the papers usually asked for, a draft request for the Arogya
 * Mitra desk, and "Indicative only; the scheme decides" (C21). The picks live in the URL, so a language
 * change draws the same answer in the new language. Nothing she says is kept: her words go to the parse
 * route once, and only a card she confirms is saved.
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
  if (!ctx.el.isConnected) return;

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

  // ---- 1. The hospital: a list, or yes/no for each one by voice.
  const hospitalStatus = statusLine();
  const hospitalByVoice = async (): Promise<string | null> => {
    for (const o of start.hospitals) {
      const r = await ctx.askYesNo(tr("p3.hospital.ask", { hospital: o.name }), {
        title: tr("p3.hospital.title"),
      });
      if (r.answer === "yes") return o.id;
      if (r.answer === null) return null;
    }
    hospitalStatus.say(tr("p3.hospital.none"));
    return null;
  };
  const select = h(
    "select",
    { name: "hospital", id: "p3-hospital" },
    h("option", { value: "" }, "—"),
    start.hospitals.map((o) =>
      h(
        "option",
        { value: o.id, selected: o.id === hospitalId },
        [o.name, tr(o.ownership === "public" ? "p3.hospital.public" : "p3.hospital.private"), o.city]
          .filter(Boolean)
          .join(" · "),
      ),
    ),
  );
  select.addEventListener("change", () => go({ hospital: select.value }));
  const picked = start.hospitals.find((o) => o.id === hospitalId) ?? null;
  const hospitalStep = h(
    "section",
    { class: "card stack", "data-step": "hospital" },
    h("h2", {}, "1. ", tr("p3.hospital.title")),
    h("label", { class: "field" }, tr("p3.hospital.pick"), select),
    picked?.demo ? h("div", { class: "chips" }, h("span", { class: "chip" }, t("me.badge.demo"))) : null,
    h(
      "div",
      { class: "row" },
      h(
        "button",
        {
          class: "btn lg",
          type: "button",
          onclick: guard(async () => {
            const id = await hospitalByVoice();
            if (id) go({ hospital: id });
          }),
        },
        icon("mic"),
        tr("p3.hospital.byVoice"),
      ),
    ),
    hospitalStatus.el,
  );

  // ---- 2. The operation: found in her record, a button for each one Dictora knows, said, or typed.
  const procStatus = statusLine();
  const procedureByVoice = async (st: Status): Promise<string | null> => {
    const words = await listen(tr("p3.proc.prompt"), st);
    return words ? procedureChoice(words) : null;
  };
  const planned = start.planned;
  const typed = h("input", {
    type: "text",
    name: "procedure",
    maxlength: 200,
    autocomplete: "off",
    value: res.status === "unknown_procedure" ? (res.asked ?? "") : "",
  });
  const typedForm = h(
    "form",
    { class: "row", novalidate: true },
    h("label", { class: "field" }, tr("p3.proc.other"), typed),
    h("button", { class: "btn", type: "submit" }, tr("p3.proc.go")),
  );
  typedForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const choice = procedureChoice(typed.value);
    if (choice) go({ procedure: choice });
  });
  const procStep = h(
    "section",
    { class: "card stack", "data-step": "procedure" },
    h("h2", {}, "2. ", tr("p3.proc.title")),
    planned
      ? h(
          "div",
          { class: "stack" },
          h("p", {}, tr("p3.proc.found", { procedure: planned.name })),
          h("p", { class: "small muted" }, `“${planned.sourceText}”`),
          h(
            "div",
            { class: "chips" },
            h("span", { class: `chip ${LABEL_CHIP[planned.label.key]}` }, icon("shield"), planned.label.text),
          ),
        )
      : null,
    h(
      "div",
      { class: "row" },
      start.procedures.map((p) =>
        h(
          "button",
          {
            class: res.procedure?.id === p.id ? "btn primary lg" : "btn lg",
            type: "button",
            "aria-pressed": res.procedure?.id === p.id ? "true" : "false",
            onclick: () => go({ procedure: p.id }),
          },
          p.name,
        ),
      ),
      h(
        "button",
        {
          class: "btn lg",
          type: "button",
          onclick: guard(async () => {
            const choice = await procedureByVoice(procStatus);
            if (choice) go({ procedure: choice });
          }),
        },
        icon("mic"),
        tr("p3.proc.say"),
      ),
    ),
    procStatus.el,
    typedForm,
  );

  // ---- 3. Her card: saved only after her yes, said or tapped (R2.4).
  const card = coverCard({ ctx, base, start, guard, go: () => go(), listen });

  // ---- 4. The answer: Play says it in her language (fixed phrases, numbers as variables, C5).
  const playNote = h("p", { class: "muted", role: "status" });
  const playAnswer = async () => {
    replace(playNote, t("me.speaking"));
    const r = await ctx.speak(res.say.join(" "));
    if (!playNote.isConnected) return;
    replace(playNote, r.blocked ? t("me.soundBlocked") : !r.spoken && !r.stopped ? t("me.noVoice") : "");
  };

  // ---- Talk me through it: each missing step by voice, then the answer, said.
  const talkStatus = statusLine();
  const talk = async () => {
    const hospital = hospitalId || (await hospitalByVoice());
    if (!hospital) return;
    const procedure =
      res.status === "ok" && res.procedure ? asked || res.procedure.id : await procedureByVoice(talkStatus);
    if (!procedure) return;
    if (!start.card) await card.byVoice(talkStatus);
    go({ hospital, procedure, play: true });
  };

  replace(
    ctx.el,
    h("h1", {}, icon("shield"), " ", t("me.tile.cover")),
    h("p", { class: "muted" }, tr("p3.intro")),
    h(
      "div",
      { class: "stack" },
      h(
        "button",
        { class: "btn primary xl", type: "button", onclick: guard(talk) },
        icon("mic"),
        tr("p3.talk"),
      ),
      talkStatus.el,
    ),
    hospitalStep,
    procStep,
    card.el,
    h(
      "section",
      { class: "stack", "data-step": "answer", "data-status": res.status, lang: tag },
      h("h2", {}, "4. ", tr("p3.answer.title")),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "btn primary play-big", type: "button", onclick: () => void playAnswer() },
          icon("play"),
          tr("p3.answer.play"),
        ),
        h(
          "button",
          { class: "btn ghost", type: "button", onclick: () => stopSpeaking() },
          icon("stop"),
          t("me.home.stop"),
        ),
      ),
      playNote,
      answerParts(res, t, guard),
    ),
  );

  if (ctx.params["play"] === "1") {
    const rest = { ...ctx.params };
    delete rest["play"];
    history.replaceState(null, "", routeHref("cover", rest));
    void playAnswer();
  }
}
