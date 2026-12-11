import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type { RecordResponse, SourceKey, TimelineEntry } from "../../../shared/schemas/platform.ts";
import type { ViewCtx } from "../ctx.ts";

/** Each source label keeps one look everywhere (C19): confirmed, AI-read, ABHA, a guest's note. */
export const LABEL_CHIP: Record<SourceKey, string> = {
  doctor_confirmed: "verified",
  transcript: "info",
  patient_recording: "ai",
  ai_read_upload: "ai",
  abha_demo: "info",
  guest_note: "warn",
};

/**
 * `#/record` (CH-09.R4): her confirmed visits at every hospital and her record items, newest first,
 * each with its source label. Only she hides or shows an entry for the doctors she shares with (C18).
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, patient } = ctx;
  const pid = encodeURIComponent(patient.patientId);
  const { entries } = await ctx.api<RecordResponse>(
    "GET",
    `/me/patients/${pid}/record?lang=${encodeURIComponent(ctx.lang)}`,
  );
  const self = patient.role === "self";

  const toggle = (e: TimelineEntry) => async () => {
    const path = e.type === "visit" ? "visits" : "items";
    await ctx.api("PATCH", `/me/patients/${pid}/${path}/${encodeURIComponent(e.id)}`, { hidden: !e.hidden });
    toast(t("me.saved"));
    await render(ctx);
  };

  const card = (e: TimelineEntry) =>
    h(
      "article",
      { class: "card stack", "data-id": e.id },
      h(
        "div",
        { class: "row between" },
        h("strong", {}, e.date ? labelDate(e.date, ctx.lang) : "—"),
        h(
          "div",
          { class: "chips" },
          e.hidden ? h("span", { class: "chip warn" }, t("me.record.hidden")) : null,
          e.demo ? h("span", { class: "chip" }, t("me.record.demo")) : null,
        ),
      ),
      h("h2", {}, e.title || "—"),
      e.hospital || e.doctor
        ? h("p", { class: "muted" }, [e.hospital, e.doctor].filter(Boolean).join(" · "))
        : null,
      h("p", {}, h("span", { class: `chip ${LABEL_CHIP[e.label.key]}` }, icon("shield"), e.label.text)),
      e.type === "visit" && e.rxCount
        ? h(
            "p",
            { class: "small" },
            icon("pill"),
            " ",
            t("me.record.medicines", { n: e.rxCount }),
            " · ",
            e.summary,
          )
        : e.summary
          ? h("p", { class: "small" }, e.summary)
          : null,
      h(
        "div",
        { class: "row" },
        h(
          "button",
          {
            class: "btn primary lg",
            type: "button",
            // A visit opens its own view; an item opens on the page that made it (CH-11).
            onclick: () =>
              e.type === "visit"
                ? ctx.go("visit", { id: e.id })
                : ctx.go(e.kind === "recording" ? "record-visit" : "upload", { item: e.id }),
          },
          icon("file"),
          t("me.record.open"),
        ),
        self
          ? h(
              "button",
              { class: "btn lg", type: "button", "aria-pressed": String(e.hidden), onclick: toggle(e) },
              icon(e.hidden ? "undo" : "x"),
              e.hidden ? t("me.record.show") : t("me.record.hide"),
            )
          : null,
      ),
    );

  replace(
    ctx.el,
    h("h1", {}, t("me.record.titleOf", { name: patient.firstName })),
    self ? null : h("p", { class: "small muted" }, t("me.record.selfOnly")),
    entries.length ? entries.map(card) : h("p", { class: "card empty" }, t("me.record.empty")),
  );
}
