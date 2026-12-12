import { AI_TIMEOUT_MS } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { LABEL_CHIP, sourceChip } from "../../lib/label-chip.ts";
import {
  adviceText,
  followUpText,
  rxInstructionLine,
  unitWord,
  WORDS,
} from "../../../shared/i18n/instructions.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type { PatientVisit } from "../../../shared/schemas/platform.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";

type Instructions = { text: string; mode: "template" | "live" | "translated" | "cached" };

/**
 * `#/visit?id=` (CH-09.R4.3): one confirmed visit as her doctor confirmed it: what was found, the
 * medicines, advice, tests, the next visit, the instructions in her language with Play, and what was
 * said. Medicine names and the doctor's own words stay as written; the frame around them is `t()`.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, lang } = ctx;
  const vid = ctx.params["id"] ?? "";
  if (!vid) return ctx.go("record");
  const base = `/me/patients/${encodeURIComponent(ctx.patient.patientId)}/visits/${encodeURIComponent(vid)}`;
  const v = await ctx.api<PatientVisit>("GET", `${base}?lang=${encodeURIComponent(lang)}`);
  const w = WORDS[lang];
  const tag = lang.slice(0, 2);

  const part = (title: string, ic: Parameters<typeof icon>[0], items: (Node | string)[]) =>
    items.length
      ? h(
          "section",
          { class: "card stack" },
          h("h2", {}, icon(ic), " ", title),
          h(
            "ul",
            { class: "me-lines" },
            items.map((x) => h("li", {}, x)),
          ),
        )
      : null;

  // The next visit in her language; the doctor's condition is quoted as the doctor's words, not left bare (BUG-144).
  const fu = v.plan.followUp;
  const next = (
    fu?.afterValue != null && fu.afterUnit
      ? [
          w.comeBack(fu.afterValue, unitWord(lang, fu.afterUnit, fu.afterValue)),
          fu.condition ? w.asSaid(fu.condition) : null,
        ]
      : [followUpText(fu, lang)]
  ).filter((x): x is string => Boolean(x));
  const ref = v.plan.referral;

  const text = h("p", { class: "patient-instructions", lang: tag }, t("me.loading"));
  const mode = h("p", { class: "small muted" });
  const note = h("p", { class: "muted", role: "status" });
  const play = h(
    "button",
    {
      class: "btn primary play-big",
      type: "button",
      disabled: true,
      onclick: async () => {
        const r = await ctx.speak(text.textContent ?? "");
        note.textContent = r.blocked ? t("me.soundBlocked") : "";
      },
    },
    icon("play"),
    t("me.visit.play"),
  );

  replace(
    ctx.el,
    h("h1", {}, `${t("me.visit.title")} · ${labelDate(v.date, lang)}`),
    h(
      "p",
      { class: "muted" },
      [v.hospital?.name, v.doctor ? [v.doctor.name, v.doctor.qualification].filter(Boolean).join(", ") : null]
        .filter(Boolean)
        .join(" · "),
    ),
    h(
      "div",
      { class: "chips" },
      sourceChip(v.label),
      v.hidden ? h("span", { class: "chip warn" }, t("me.record.hidden")) : null,
      v.demo ? h("span", { class: "chip" }, t("me.record.demo")) : null,
    ),
    part(
      t("me.visit.diagnosis"),
      "stethoscope",
      v.diagnosis.map((d) =>
        h("span", {}, d.text, " ", h("span", { class: "chip" }, t(`me.visit.kind.${d.kind}`))),
      ),
    ),
    part(
      t("me.visit.medicines"),
      "pill",
      v.plan.rx.map((rx) =>
        h(
          "span",
          { class: "stack" },
          h("span", { lang: tag }, rxInstructionLine(rx, lang)),
          rx.instructions ? h("span", { class: "small muted" }, rx.instructions) : null,
        ),
      ),
    ),
    part(
      t("me.visit.advice"),
      "info",
      v.plan.advice.map((a) => adviceText(a.text, lang)),
    ),
    part(
      t("me.visit.tests"),
      "flask",
      v.plan.investigations.map((i) => [i.name, i.specifics].filter(Boolean).join(" · ")),
    ),
    part(t("me.visit.followUp"), "calendar", next),
    part(
      t("me.visit.referral"),
      "right",
      ref
        ? [w.referral(ref.to), ref.reason ? w.asSaid(ref.reason) : null].filter((x): x is string =>
            Boolean(x),
          )
        : [],
    ),
    h(
      "section",
      { class: "card stack", "aria-labelledby": "me-instr" },
      h("h2", { id: "me-instr" }, icon("volume"), " ", t("me.visit.instructions")),
      play,
      note,
      text,
      mode,
    ),
    h(
      "section",
      { class: "card stack me-transcript", "aria-labelledby": "me-said" },
      h("h2", { id: "me-said" }, icon("message"), " ", t("me.visit.transcript")),
      h("p", {}, h("span", { class: `chip ${LABEL_CHIP[v.transcriptLabel.key]}` }, v.transcriptLabel.text)),
      v.transcript.length
        ? h(
            "ul",
            { class: "me-lines" },
            v.transcript.map((line) =>
              h(
                "li",
                {},
                h("strong", {}, line.speaker === "doctor" ? t("me.visit.doctor") : t("me.visit.patient")),
                h("p", { class: "orig", lang: line.lang.slice(0, 2) }, line.text),
                line.english && line.english !== line.text
                  ? h("p", { class: "small muted", lang: "en" }, line.english)
                  : null,
              ),
            ),
          )
        : h("p", { class: "muted" }, t("me.visit.noTranscript")),
    ),
  );

  try {
    const r = await ctx.api<Instructions>(
      "GET",
      `${base}/instructions?lang=${encodeURIComponent(lang)}`,
      undefined,
      {
        timeoutMs: AI_TIMEOUT_MS,
      },
    );
    text.textContent = r.text;
    mode.textContent = t(`me.visit.mode.${r.mode}`);
    play.disabled = false;
  } catch (err) {
    text.textContent = errorText(err, t);
  }
}
