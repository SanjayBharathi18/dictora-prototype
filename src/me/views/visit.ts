import { AI_TIMEOUT_MS } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { LABEL_CHIP } from "../../lib/label-chip.ts";
import { toast } from "../../lib/toast.ts";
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
import { sourceLine } from "./record.ts";

type Instructions = { text: string; mode: "template" | "live" | "translated" | "cached" };

/**
 * `#/visit?id=`: one confirmed visit as her doctor confirmed it. Her instructions in her language
 * come first, with Play; then what was found, the medicines, advice, tests, the next visit and any referral, as
 * short lists; what was said is folded away. Medicine names and the doctor's own words stay as written; the frame
 * around them is `t()`. On her own profile, one switch hides the visit from doctors she shares with.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, lang } = ctx;
  const vid = ctx.params["id"] ?? "";
  if (!vid) return ctx.go("record");
  const pid = encodeURIComponent(ctx.patient.patientId);
  const base = `/me/patients/${pid}/visits/${encodeURIComponent(vid)}`;
  const v = await ctx.api<PatientVisit>("GET", `${base}?lang=${encodeURIComponent(lang)}`);
  const w = WORDS[lang];
  const tag = lang.slice(0, 2);
  const self = ctx.patient.role === "self";

  /** A short list under its heading; nothing at all when the doctor said nothing of the kind. */
  const part = (id: string, title: string, items: (Node | string)[]) =>
    items.length
      ? h(
          "section",
          { "aria-labelledby": id },
          h("div", { class: "sec-h" }, h("h2", { id }, title)),
          h(
            "ul",
            { class: "me-items" },
            items.map((x) => h("li", {}, x)),
          ),
        )
      : null;

  // The next visit in her language; the doctor's condition is quoted as the doctor's words, not left bare.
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
  const mode = h("p", { class: "me-mode" });
  const note = h("p", { class: "me-note", role: "status" });
  const play = h(
    "button",
    {
      class: "btn primary lg block",
      type: "button",
      disabled: true,
      onclick: async () => {
        const r = await ctx.speak(text.textContent ?? "");
        note.textContent = r.blocked ? t("me.soundBlocked") : "";
      },
    },
    icon("play", { fill: true }),
    t("me.visit.play"),
  );

  /** Says so under the heading while the visit is hidden; follows the switch. */
  const hiddenLine = h(
    "p",
    { class: "me-src-line", hidden: v.hidden ? null : true },
    h("span", { class: "src warn" }, icon("eyeOff"), t("me.record.hidden")),
  );

  /** Hidden from doctors she shares with, or shown again: her choice, saved at once. */
  const hideSwitch = () => {
    const box = h("input", {
      type: "checkbox",
      class: "switch",
      role: "switch",
      id: "me-hide",
      checked: v.hidden ? true : null,
    });
    box.addEventListener("change", () => {
      const hidden = box.checked;
      box.disabled = true;
      ctx
        .api("PATCH", `/me/patients/${pid}/visits/${encodeURIComponent(v.id)}`, { hidden })
        .then(() => {
          v.hidden = hidden;
          hiddenLine.hidden = !hidden;
          toast(hidden ? t("me.record.hidden") : t("me.saved"));
        })
        .catch((err: unknown) => {
          box.checked = !hidden;
          toast(errorText(err, t), { tone: "danger" });
        })
        .finally(() => (box.disabled = false));
    });
    return h(
      "div",
      { class: "rows me-settings" },
      h(
        "label",
        { class: "rowlink", for: "me-hide" },
        h("span", { class: "ri" }, icon("eyeOff")),
        h("span", { class: "rt" }, t("me.record.hide")),
        box,
      ),
    );
  };

  const who = [
    v.doctor ? [v.doctor.name, v.doctor.qualification].filter(Boolean).join(", ") : null,
    v.hospital?.name,
  ]
    .filter(Boolean)
    .join(", ");

  replace(
    ctx.el,
    h(
      "header",
      { class: "me-head" },
      h("h1", {}, t("me.visit.on", { date: labelDate(v.date, lang) })),
      who ? h("p", { class: "me-lead" }, who) : null,
      h("p", { class: "me-src-line" }, sourceLine(v.label)),
      hiddenLine,
    ),
    h(
      "section",
      { "aria-labelledby": "me-instr" },
      h("div", { class: "sec-h" }, h("h2", { id: "me-instr" }, t("me.visit.instructions"))),
      h("div", { class: "card me-say" }, play, note, text, mode),
    ),
    part(
      "me-dx",
      t("me.visit.diagnosis"),
      v.diagnosis.map((d) =>
        h(
          "span",
          { class: "me-dx-line" },
          h("b", { class: "dx" }, d.text),
          h("span", { class: "chip" }, t(`me.visit.kind.${d.kind}`)),
        ),
      ),
    ),
    part(
      "me-rx",
      t("me.visit.medicines"),
      v.plan.rx.map((rx) =>
        h(
          "span",
          { class: "me-rx-line" },
          h("b", { lang: tag }, rxInstructionLine(rx, lang)),
          rx.instructions ? h("span", {}, rx.instructions) : null,
        ),
      ),
    ),
    part(
      "me-advice",
      t("me.visit.advice"),
      v.plan.advice.map((a) => adviceText(a.text, lang)),
    ),
    part(
      "me-tests",
      t("me.visit.tests"),
      v.plan.investigations.map((i) => [i.name, i.specifics].filter(Boolean).join(", ")),
    ),
    part("me-next", t("me.visit.followUp"), next),
    part(
      "me-ref",
      t("me.visit.referral"),
      ref
        ? [w.referral(ref.to), ref.reason ? w.asSaid(ref.reason) : null].filter((x): x is string =>
            Boolean(x),
          )
        : [],
    ),
    h(
      "details",
      { class: "me-fold me-transcript" },
      h("summary", {}, icon("message"), h("span", {}, t("me.visit.transcript")), icon("expand")),
      h(
        "div",
        { class: "me-fold-body" },
        h("p", {}, h("span", { class: `chip ${LABEL_CHIP[v.transcriptLabel.key]}` }, v.transcriptLabel.text)),
        v.transcript.length
          ? h(
              "div",
              { class: "me-said" },
              v.transcript.map((line) =>
                h(
                  "p",
                  {},
                  h(
                    "small",
                    {},
                    line.speaker === "doctor"
                      ? t("me.visit.doctor")
                      : line.speaker === "companion" // someone with her, by relation when heard
                        ? [t("me.visit.companion"), line.label].filter(Boolean).join(" · ")
                        : t("me.visit.patient"),
                  ),
                  h("span", { class: "orig", lang: line.lang.slice(0, 2) }, line.text),
                  line.english && line.english !== line.text
                    ? h("span", { class: "en", lang: "en" }, line.english)
                    : null,
                ),
              ),
            )
          : h("p", { class: "me-note" }, t("me.visit.noTranscript")),
      ),
    ),
    self ? hideSwitch() : h("p", { class: "me-note me-self-only" }, t("me.record.selfOnly")),
  );

  try {
    const r = await ctx.api<Instructions>(
      "GET",
      `${base}/instructions?lang=${encodeURIComponent(lang)}`,
      undefined,
      { timeoutMs: AI_TIMEOUT_MS },
    );
    text.textContent = r.text;
    mode.textContent = t(`me.visit.mode.${r.mode}`);
    play.disabled = false;
  } catch (err) {
    text.textContent = errorText(err, t);
  }
}
