import { h, icon, replace, type IconName } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { canSpeak } from "../../voice/speak.ts";
import { doseLine, doseWhat } from "../../../shared/patient/dose-line.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type { CheckinAnswer, Dose, DoseStatus, Today } from "../../../shared/schemas/platform.ts";
import type { ViewCtx } from "../ctx.ts";
import { routeHref } from "../router.ts";

const IST_MS = 330 * 60_000;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** The demo clock's time, for this tab only. */
const DEMO_TIME_KEY = "dictora:me.demoTime";
/** Today's doses were said once on opening (R5.2): per tab, profile and day. */
const SAID_KEY = "dictora:me.said";
/** The demo clock's quick picks: the usual dose times. */
const QUICK_TIMES = ["08:00", "14:00", "20:00"];

const STATUS_CHIP: Record<DoseStatus, string> = {
  due: "info",
  missed: "danger",
  upcoming: "",
  taken: "done",
  not_taken: "warn",
};

/** The tiles on home: every view of the app; the ones still to come say "Coming soon". */
const TILES: { view: string; key: string; icon: IconName }[] = [
  { view: "record", key: "me.tile.record", icon: "history" },
  { view: "share", key: "me.tile.share", icon: "share" },
  { view: "upload", key: "me.tile.upload", icon: "upload" },
  { view: "record-visit", key: "me.tile.recordVisit", icon: "mic" },
  { view: "talk", key: "me.tile.talk", icon: "message" },
  { view: "nearby", key: "me.tile.nearby", icon: "mapPin" },
  { view: "cover", key: "me.tile.cover", icon: "shield" },
  { view: "similar", key: "me.tile.similar", icon: "handshake" },
  { view: "family", key: "me.tile.family", icon: "users" },
  { view: "settings", key: "me.tile.settings", icon: "settings" },
];

function store(key: string, value?: string | null): string | null {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* storage unavailable: lasts for this page only */
  }
  return null;
}

const istDay = (ms: number) => new Date(ms + IST_MS).toISOString().slice(0, 10);
const istTime = (iso: string) => new Date(Date.parse(iso) + IST_MS).toISOString().slice(11, 16);

/** The browser lets a page speak only after a tap on it; before that, she taps Play (BUG-037). */
function mayAutoSpeak(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : false;
}

/**
 * `#/home` (CH-09.R5): today's doses from her confirmed prescriptions, each answered by tap or voice,
 * and Play to hear them; the follow-ups coming up; and a tile for every view. On opening, the doses
 * due now or missed are said once, each followed by "Did you take it?" (R5.2).
 */
export async function render(ctx: ViewCtx, opts: { sayNow?: boolean } = {}): Promise<void> {
  const { t, patient } = ctx;
  const pid = encodeURIComponent(patient.patientId);
  const demoTime = ctx.cfg.demo ? store(DEMO_TIME_KEY) : null;
  const now = demoTime && TIME_RE.test(demoTime) ? `${istDay(Date.now())}T${demoTime}:00+05:30` : null;
  const today = await ctx.api<Today>(
    "GET",
    `/me/patients/${pid}/today${now ? `?now=${encodeURIComponent(now)}` : ""}`,
  );
  const lang = ctx.lang;
  const open = today.doses.filter((d) => d.status === "due" || d.status === "missed");
  const note = h("p", { class: "muted", role: "status" });

  const checkin = async (dose: Dose, answer: CheckinAnswer, method: "voice" | "tap") => {
    await ctx.api("POST", `/me/patients/${pid}/checkins`, {
      visitId: dose.visitId,
      rxItemId: dose.rxItemId,
      dueAt: dose.dueAt,
      answer,
      method,
    });
  };

  const answerByVoice = async (dose: Dose) => {
    const r = await ctx.askYesNo(doseLine(dose, lang), { title: t("me.home.today") });
    if (!r.answer) return false;
    await checkin(dose, r.answer === "yes" ? "taken" : "not_taken", r.method);
    return true;
  };

  // Play: each open dose, then "Did you take it?"; with none open, what is left for today.
  const sayToday = async () => {
    if (!open.length) {
      const text = today.doses.length
        ? today.doses.map((d) => doseWhat(d, lang)).join(" ")
        : t("me.home.none");
      const r = await ctx.speak(text);
      if (r.blocked) note.textContent = t("me.soundBlocked");
      return;
    }
    let answered = false;
    for (const dose of open) {
      if (!(await answerByVoice(dose))) break;
      answered = true;
    }
    if (answered) {
      toast(t("me.saved"));
      await render(ctx);
    }
  };

  const doseCard = (dose: Dose) => {
    const answerable = dose.status === "due" || dose.status === "missed" || dose.status === "not_taken";
    const tap = (answer: CheckinAnswer) => async () => {
      await checkin(dose, answer, "tap");
      toast(t("me.saved"));
      await render(ctx);
    };
    return h(
      "article",
      { class: "card me-dose", "data-id": `${dose.rxItemId}@${dose.dueAt}` },
      h(
        "div",
        { class: "row between" },
        h("span", { class: `chip ${STATUS_CHIP[dose.status]}` }, t(`me.status.${dose.status}`)),
        h("span", { class: "num faint" }, icon("clock"), " ", istTime(dose.dueAt)),
      ),
      h("p", { class: "me-what", lang: lang.slice(0, 2) }, doseWhat(dose, lang)),
      answerable
        ? h(
            "div",
            { class: "me-answer" },
            h(
              "button",
              { class: "btn primary lg", type: "button", onclick: tap("taken") },
              icon("check"),
              t("me.home.taken"),
            ),
            h("button", { class: "btn lg", type: "button", onclick: tap("not_taken") }, t("me.home.notYet")),
            h(
              "button",
              {
                class: "btn lg",
                type: "button",
                "aria-label": t("me.home.voice"),
                title: t("me.home.voice"),
                onclick: async () => {
                  if (await answerByVoice(dose)) {
                    toast(t("me.saved"));
                    await render(ctx);
                  }
                },
              },
              icon("mic"),
            ),
          )
        : null,
    );
  };

  const demoClock = () => {
    const input = h("input", {
      class: "text",
      type: "time",
      "aria-label": t("me.home.demoClock"),
      value: demoTime ?? istTime(today.now),
    });
    const setTime = (v: string | null) => {
      store(DEMO_TIME_KEY, v);
      void render(ctx, { sayNow: v !== null });
    };
    return h(
      "section",
      { class: "card stack", "aria-labelledby": "me-clock" },
      h("h2", { id: "me-clock" }, icon("timer"), " ", t("me.home.demoClock")),
      h("p", { class: "small muted" }, t("me.home.demoClockNote")),
      h(
        "p",
        {},
        h("strong", {}, now ? t("me.home.demoClockAt", { time: demoTime! }) : t("me.home.demoClockReal")),
        now ? null : ` · ${istTime(today.now)}`,
      ),
      h(
        "div",
        { class: "row" },
        input,
        h(
          "button",
          {
            class: "btn",
            type: "button",
            onclick: () => (TIME_RE.test(input.value) ? setTime(input.value) : input.focus()),
          },
          t("me.home.demoClockSet"),
        ),
        QUICK_TIMES.map((x) => h("button", { class: "btn", type: "button", onclick: () => setTime(x) }, x)),
        now
          ? h(
              "button",
              { class: "btn ghost", type: "button", onclick: () => setTime(null) },
              t("me.home.demoClockReal"),
            )
          : null,
      ),
    );
  };

  const play = h(
    "button",
    { class: "btn primary play-big", type: "button", onclick: () => void sayToday() },
    icon("play"),
    t("me.home.play"),
  );

  replace(
    ctx.el,
    h(
      "h1",
      {},
      patient.role === "self"
        ? t("me.home.hello", { name: patient.firstName })
        : t("me.home.todayFor", { name: patient.firstName }),
    ),
    play,
    note,
    h(
      "section",
      { class: "stack", "aria-labelledby": "me-today" },
      h("h2", { id: "me-today" }, icon("pill"), " ", t("me.home.today")),
      today.doses.length ? today.doses.map(doseCard) : h("p", { class: "card empty" }, t("me.home.none")),
    ),
    today.followUps.length
      ? h(
          "section",
          { class: "card stack", "aria-labelledby": "me-next" },
          h("h2", { id: "me-next" }, icon("calendar"), " ", t("me.home.followUps")),
          h(
            "ul",
            { class: "me-lines" },
            today.followUps.map((f) =>
              h(
                "li",
                {},
                t("me.home.followUpWith", {
                  doctor: f.doctor ?? t("label.a_doctor"),
                  date: labelDate(f.date, lang),
                }),
                f.hospital ? h("span", { class: "muted" }, ` · ${f.hospital}`) : null,
                f.condition ? h("p", { class: "small muted" }, f.condition) : null,
              ),
            ),
          ),
        )
      : null,
    h(
      "nav",
      { class: "me-tiles", "aria-label": t("me.home.more") },
      TILES.map((x) => h("a", { class: "btn lg", href: routeHref(x.view) }, icon(x.icon), t(x.key))),
    ),
    today.demoClock && ctx.cfg.demo ? demoClock() : null,
  );
  if (ctx.cfg.demo) void import("./demo-steps.ts").then((m) => m.mountDemoSteps(ctx, render)); // CH-16
  void import("./replies-chip.ts").then((m) => m.mountRepliesChip(ctx)); // CH-16: "Dr X replied"

  if (!(await canSpeak(lang))) note.textContent = t("me.noVoice");

  // Said once on opening, or at once after the demo clock is set (a tap, so sound is allowed).
  const said = `${SAID_KEY}.${patient.patientId}.${istDay(Date.parse(today.now))}`;
  if (open.length && (opts.sayNow || (!store(said) && mayAutoSpeak()))) {
    store(said, "1");
    await sayToday();
  }
}
