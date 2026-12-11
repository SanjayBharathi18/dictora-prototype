import { h, icon, replace } from "../../lib/dom.ts";
import { ApiErr } from "../../lib/api.ts";
import { createT, type Vars } from "../../../shared/i18n/t.ts";
import { ui, type JourneyKey } from "../../../shared/i18n/ui/journey.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import { MEENAKSHI } from "../../../shared/demo/meenakshi.ts";
import {
  AfterSurgeryResult,
  JourneyStatus,
  RUNBOOK_URL,
  type AfterSurgeryStatus,
} from "../../../shared/demo/knee-journey.ts";
import type { ViewCtx } from "../ctx.ts";

/** The home's demo clock, "HH:MM" for this tab (home.ts reads it on every draw). */
const DEMO_TIME_KEY = "dictora:me.demoTime";
const BOX_ID = "me-demo-steps";
const translate = createT([{ ui }]);

type Redraw = (ctx: ViewCtx, opts?: { sayNow?: boolean }) => Promise<void>;

/**
 * The Demo steps box on the patient app home (CH-16.R3), in demo mode only: "After surgery" (the time skip,
 * on Meenakshi's profile), "Set the demo clock to 8 PM", and the runbook. home.ts loads this module only in
 * demo mode, after drawing, and passes its own `render` to draw home again.
 */
export function mountDemoSteps(ctx: ViewCtx, redraw: Redraw): void {
  // Home only (she may have moved on while this module loaded), and once per draw.
  if (!ctx.cfg.demo || !ctx.el.querySelector("#me-today") || ctx.el.querySelector(`#${BOX_ID}`)) return;
  const tj = (key: JourneyKey, vars?: Vars) => translate(key, ctx.lang, vars);
  const isHer = ctx.patient.patientId === MEENAKSHI.patientId;
  const status = h("div", { class: "stack", "aria-live": "polite" });

  const show = (s: AfterSurgeryStatus) => {
    after.disabled = s.done;
    if (!s.visits.length) return replace(status);
    replace(
      status,
      h("p", {}, h("strong", {}, tj("journey.after.done"))),
      h(
        "ul",
        { class: "me-lines" },
        s.visits.map((v) =>
          h(
            "li",
            {},
            `${tj(`journey.after.kind.${v.kind}`)} · ${labelDate(v.date, ctx.lang)}`,
            v.from ? ` (${tj("journey.after.moved", { date: labelDate(v.from, ctx.lang) })})` : null,
          ),
        ),
      ),
    );
  };

  const runAfter = async () => {
    const headers: Record<string, string> = {};
    if (ctx.cfg.hosted) {
      // The shared demo: only the team may change it, as with the demo reset (BUG-064).
      const code = window.prompt(tj("journey.after.adminCode"));
      if (!code) return;
      headers["x-demo-admin"] = code;
    }
    after.disabled = true;
    replace(status, h("p", { class: "small muted" }, tj("journey.after.working")));
    try {
      show(
        AfterSurgeryResult.parse(
          await ctx.api("POST", "/demo/journey/after-surgery", undefined, { headers }),
        ),
      );
      await redraw(ctx); // today's doses are the discharge medicines now
    } catch (e) {
      const message = e instanceof ApiErr ? [e.message, e.hint].filter(Boolean).join(" ") : String(e);
      replace(status, h("p", { class: "small" }, tj("journey.after.failed", { message })));
      after.disabled = false;
    }
  };

  const after = h(
    "button",
    { class: "btn", type: "button", onclick: () => void runAfter() },
    icon("calendar"),
    tj("journey.after.button"),
  );
  const clock = h(
    "button",
    {
      class: "btn",
      type: "button",
      onclick: () => {
        try {
          sessionStorage.setItem(DEMO_TIME_KEY, "20:00");
        } catch {
          /* storage unavailable: home keeps the real time */
        }
        void redraw(ctx, { sayNow: true });
      },
    },
    icon("clock"),
    tj("journey.clock.button"),
  );

  ctx.el.append(
    h(
      "section",
      { id: BOX_ID, class: "card stack", "aria-labelledby": `${BOX_ID}-h` },
      h(
        "h2",
        { id: `${BOX_ID}-h` },
        icon("info"),
        " ",
        tj("journey.box.title"),
        " ",
        h("span", { class: "chip" }, ctx.t("me.record.demo")),
      ),
      h("p", { class: "small muted" }, tj("journey.box.note")),
      h("div", { class: "row" }, isHer ? after : null, clock),
      h("p", { class: "small muted" }, isHer ? tj("journey.after.hint") : tj("journey.after.onlyHer")),
      status,
      h(
        "p",
        {},
        h(
          "a",
          { href: RUNBOOK_URL, target: "_blank", rel: "noopener noreferrer" },
          icon("file"),
          " ",
          tj("journey.runbook"),
        ),
      ),
    ),
  );

  if (isHer)
    ctx
      .api("GET", "/demo/journey")
      .then((r) => show(JourneyStatus.parse(r).afterSurgery))
      .catch(() => {
        /* the box still works; the status shows after the step */
      });
}
