import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { reducedMotion, rollNumber, withTransition, words } from "../../lib/ui.ts";
import { canSpeak, mayAutoSpeak } from "../../voice/speak.ts";
import { doseLine, doseWhat } from "../../../shared/patient/dose-line.ts";
import { WORDS } from "../../../shared/i18n/instructions.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import { istDay, istTime } from "../../../shared/time/days.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type { Feeling, FeelingAsk, ThreadResponse } from "../../../shared/schemas/patient.ts";
import type {
  CheckinAnswer,
  Dose,
  DoseStatus,
  FollowUpDue,
  RecordResponse,
  Today,
} from "../../../shared/schemas/platform.ts";
import type { ViewCtx } from "../ctx.ts";
import { banner, whenTile } from "../app.ts";
import { errorText } from "../errors.ts";
import { relationText } from "../relations.ts";
import { routeHref } from "../router.ts";
import { tpOf } from "./talk-text.ts";

/** Today's doses were said once on opening: per tab, profile and day. */
const SAID_KEY = "dictora:me.said";
/** The doses she answered "Not sure" today: the server keeps them open, so this tab remembers the pick. */
const UNSURE_KEY = "dictora:me.unsure";
/** A dose is due from an hour before its time to an hour after (shared/patient/reminders.ts). */
const DUE_WINDOW_MS = 60 * 60_000;

type Part = "morning" | "afternoon" | "night";

const ANSWERS: readonly CheckinAnswer[] = ["taken", "not_taken", "unsure"];
const ANSWER_KEY: Record<CheckinAnswer, string> = {
  taken: "me.home.taken",
  not_taken: "me.home.notTaken",
  unsure: "me.home.notSure",
};
const MARKED_KEY: Record<CheckinAnswer, string> = {
  taken: "me.home.markedTaken",
  not_taken: "me.home.markedNotTaken",
  unsure: "me.home.markedNotSure",
};
/** The colour the highlight slides in with: green for taken, grey for not taken, amber for not sure. */
const ANSWER_HL: Record<CheckinAnswer, string> = {
  taken: "var(--c-verified)",
  not_taken: "var(--c-ink-2)",
  unsure: "var(--c-warn)",
};
const FEELINGS: readonly Feeling[] = ["better", "same", "worse"];
const FEELING_HL: Record<Feeling, string> = {
  better: "var(--c-verified)",
  same: "var(--c-ink-2)",
  worse: "var(--c-danger)",
};
const FEEL_ASK: Record<FeelingAsk, string> = {
  knee: "me.home.feel.knee",
  hip: "me.home.feel.hip",
  general: "me.home.feel.general",
};
const PART_KEY: Record<Part, string> = {
  morning: "me.home.part.morning",
  afternoon: "me.home.part.afternoon",
  night: "me.home.part.night",
};
const GREETING: Record<Part, string> = {
  morning: "me.home.morning",
  afternoon: "me.home.afternoon",
  night: "me.home.evening",
};

/**
 * The time in the lead line: "8 pm" or "7:30 am" in English; the other languages keep
 * "20:00", which their own words around it ("बजे", "மணிக்கு") read as a clock time.
 */
function leadTime(iso: string, lang: string): string {
  const hhmm = istTime(iso);
  if (!lang.startsWith("en")) return hhmm;
  const [hh = 0, mm = 0] = hhmm.split(":").map(Number);
  const hour = hh % 12 || 12;
  return `${mm ? `${hour}:${String(mm).padStart(2, "0")}` : hour} ${hh < 12 ? "am" : "pm"}`;
}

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

/** A list of ids kept in this tab; anything else stored there reads as none. */
function storedSet(key: string): Set<string> {
  try {
    const v: unknown = JSON.parse(store(key) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

const doseKey = (d: Dose) => `${d.rxItemId}@${d.dueAt}`;
const partOf = (hour: number): Part => (hour < 12 ? "morning" : hour < 17 ? "afternoon" : "night");
const doseHour = (d: Dose) => Number(d.dueAt.slice(11, 13));

/** The medicine as the doctor wrote it, and how to take it in her words ("1 tablet, after food"). */
function doseParts(dose: Dose, lang: LangCode): { name: string; how: string } {
  const w = WORDS[lang];
  const name = [dose.medicine, dose.strength?.replace(/\s*(mg|mcg|ml|g|%)$/i, "")].filter(Boolean).join(" ");
  const amount = dose.dose ? dose.dose.replace(/tablets?/, w.tablet).replace(/capsules?/, w.capsule) : "";
  const timing = dose.timing && dose.timing !== "any" ? w[dose.timing] : "";
  return { name, how: [amount, timing].filter(Boolean).join(", ") };
}

/**
 * The three-way answer: three buttons in a white well, and a highlight that slides (and springs) to the
 * one picked, in that answer's colour. `set` moves it without drawing the buttons again.
 */
function segment<V extends string>(opts: {
  values: readonly V[];
  label: (v: V) => string;
  colour: Record<V, string>;
  picked: V | null;
  labelledBy: string;
  onPick: (v: V) => void;
}): { el: HTMLElement; set: (v: V | null) => void } {
  const buttons = opts.values.map((v) =>
    h(
      "button",
      { type: "button", "aria-pressed": "false", onclick: () => opts.onPick(v) },
      h("span", { class: "w" }, opts.label(v)),
      h("span", { class: "w", "aria-hidden": "true" }, opts.label(v)),
    ),
  );
  const el = h(
    "div",
    {
      class: "me-seg",
      role: "group",
      "aria-labelledby": opts.labelledBy,
      style: `--n:${opts.values.length}`,
    },
    h("i", { class: "hl", "aria-hidden": "true" }),
    buttons,
  );
  const set = (v: V | null) => {
    const i = v === null ? -1 : opts.values.indexOf(v);
    if (v !== null && i >= 0) {
      el.style.setProperty("--i", String(i));
      el.style.setProperty("--hl", opts.colour[v]);
      el.dataset["picked"] = v;
    } else delete el.dataset["picked"];
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
  };
  set(opts.picked);
  return { el, set };
}

/**
 * `#/home`: the greeting and what is left to mark; today's doses by part of the
 * day, each answered with one tap (Taken, Not taken, Not sure) and naming the doctor who prescribed it; how her
 * knee is today; the next visit; the banner. The tab bar under it (app.ts, tabbar.ts) opens everything else, and
 * its mic opens Ask. On opening, the doses due now or missed are said once, each followed by "Did you take it?"
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, patient, lang } = ctx;
  const tp = tpOf(ctx.t);
  const pid = encodeURIComponent(patient.patientId);
  const self = patient.role === "self";
  const load = () => ctx.api<Today>("GET", `/me/patients/${pid}/today`);
  const q = `?lang=${encodeURIComponent(lang)}`;
  // Who prescribed each medicine (her record) and how her knee is (her thread): home works without either.
  const [loaded, record, thread] = await Promise.all([
    load(),
    ctx.api<RecordResponse>("GET", `/me/patients/${pid}/record${q}`).catch(() => null),
    self ? ctx.api<ThreadResponse>("GET", `/me/patients/${pid}/thread${q}`).catch(() => null) : null,
  ]);
  let today = loaded;
  const doctorOf = new Map<string, string>();
  for (const e of record?.entries ?? []) if (e.type === "visit" && e.doctor) doctorOf.set(e.id, e.doctor);
  const unsureKey = `${UNSURE_KEY}.${patient.patientId}.${istDay(Date.parse(today.now))}`;
  const unsure = storedSet(unsureKey);
  let feeling: Feeling | null = thread?.feeling.today ?? null;
  const note = h("p", { class: "me-note", role: "status" });
  const lead = h("p", { class: "me-lead" });
  /** The greeting's words arrive one by one when home opens, not when it is drawn again. */
  let reveal = !reducedMotion();

  /** Waiting for her answer: due now or missed, and not answered "Not sure" in this tab. */
  const toMark = (d: Dose) => (d.status === "due" || d.status === "missed") && !unsure.has(doseKey(d));
  const pickOf = (d: Dose): CheckinAnswer | null =>
    d.status === "taken" || d.status === "not_taken" ? d.status : unsure.has(doseKey(d)) ? "unsure" : null;
  /** The status a dose has without an answer, by the clock, as the server works it out. */
  const byClock = (d: Dose): DoseStatus => {
    const gap = Date.parse(today.now) - Date.parse(d.dueAt);
    return Math.abs(gap) <= DUE_WINDOW_MS ? "due" : gap > 0 ? "missed" : "upcoming";
  };

  const checkin = (dose: Dose, answer: CheckinAnswer, method: "voice" | "tap") =>
    ctx.api("POST", `/me/patients/${pid}/checkins`, {
      visitId: dose.visitId,
      rxItemId: dose.rxItemId,
      dueAt: dose.dueAt,
      answer,
      method,
    });

  /** Her answer on this page: the dose's status, and the "Not sure" this tab remembers. */
  const apply = (dose: Dose, answer: CheckinAnswer | null) => {
    const key = doseKey(dose);
    if (answer === "unsure") unsure.add(key);
    else unsure.delete(key);
    store(unsureKey, JSON.stringify([...unsure]));
    dose.status = answer === "taken" || answer === "not_taken" ? answer : byClock(dose);
  };

  // ---- What is left to mark: the line under the greeting, and the count beside each part of the day ----
  const drawLead = () => {
    if (!today.doses.length) return replace(lead);
    const n = today.doses.filter(toMark).length;
    const left = n === 1 ? t("me.home.leadDueOne") : n ? t("me.home.leadDue", { n }) : t("me.home.leadDone");
    const next = today.doses
      .filter((d) => d.status === "upcoming")
      .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))[0];
    const nextText = next
      ? t("me.home.next", { medicine: doseParts(next, lang).name, time: leadTime(next.dueAt, lang) })
      : "";
    lead.classList.toggle("reveal", reveal);
    replace(
      lead,
      reveal ? words(left, 4, 40) : left,
      next ? " " : null,
      next ? h("b", {}, reveal ? words(nextText, 12, 40) : nextText) : null,
    );
  };
  const counts = new Map<Part, HTMLElement>();
  const drawCounts = () => {
    for (const [part, el] of counts) {
      const list = today.doses.filter((d) => partOf(doseHour(d)) === part);
      const n = list.filter(toMark).length;
      const shown = el.querySelector<HTMLElement>(".me-count");
      if (n && shown) {
        rollNumber(shown, n);
        continue;
      }
      if (n) {
        const num = h("span", { class: "me-count" });
        rollNumber(num, n);
        replace(el, num, " ", t("me.home.toMark"));
      } else replace(el, list.every((d) => d.status === "upcoming") ? t("me.status.upcoming") : "");
    }
  };

  // ---- A dose answered by tap: the highlight moves at once, the answer saves, Undo puts the last one back ----
  const queue = new Map<string, Promise<unknown>>();
  const answerTap =
    (dose: Dose, card: HTMLElement, set: (v: CheckinAnswer | null) => void) => (v: CheckinAnswer) => {
      const prev = pickOf(dose);
      if (prev === v) return;
      const save = (answer: CheckinAnswer, back: CheckinAnswer | null) => {
        apply(dose, answer);
        set(answer);
        drawCounts();
        drawLead();
        card.querySelector(".me-missed")?.remove();
        // One dose's answers save in the order she gave them.
        const key = doseKey(dose);
        const run = (queue.get(key) ?? Promise.resolve())
          .catch(() => undefined)
          .then(() => checkin(dose, answer, "tap"));
        queue.set(key, run);
        run.catch((err: unknown) => {
          apply(dose, back);
          set(back);
          drawCounts();
          drawLead();
          toast(errorText(err, t), { tone: "danger" });
        });
      };
      navigator.vibrate?.(8);
      save(v, prev);
      if (v === "taken" && !reducedMotion()) {
        card.classList.remove("pulse-ok");
        void card.offsetWidth; // start the pulse again
        card.classList.add("pulse-ok");
      }
      // Undo only when there is an answer to go back to: a check-in is kept, never deleted.
      toast(t(MARKED_KEY[v]), prev ? { action: { label: t("me.undo"), run: () => save(prev, v) } } : {});
    };

  const answerByVoice = async (dose: Dose) => {
    const r = await ctx.askYesNo(doseLine(dose, lang), { title: t("me.home.today") });
    if (!r.answer) return false;
    await checkin(dose, r.answer === "yes" ? "taken" : "not_taken", r.method);
    return true;
  };

  // Today's medicines aloud: each dose still to mark, then "Did you take it?"; with none, what is left for today.
  const sayToday = async () => {
    if (!(await canSpeak(lang))) return;
    const due = today.doses.filter(toMark);
    if (!due.length) {
      const text = today.doses.length
        ? today.doses.map((d) => doseWhat(d, lang)).join(" ")
        : t("me.home.none");
      const r = await ctx.speak(text);
      if (r.blocked) note.textContent = t("me.soundBlocked");
      return;
    }
    let answered = false;
    for (const dose of due) {
      if (!(await answerByVoice(dose))) break;
      answered = true;
    }
    if (answered) {
      toast(t("me.saved"));
      today = await load();
      withTransition(draw, "fade");
    }
  };

  // ---- The parts of the page ----
  /** The course line: "Day 3 of 14" over a thin bar that fills to where she is in it. */
  const courseLine = (c: NonNullable<Dose["course"]>) =>
    h(
      "div",
      { class: "me-course" },
      h("span", {}, t("me.home.courseDay", { day: c.day, days: c.days })),
      h(
        "span",
        { class: "bar", "aria-hidden": "true" },
        h("i", { style: `--p:${Math.min(100, (c.day / c.days) * 100).toFixed(1)}%` }),
      ),
    );

  const doseCard = (dose: Dose, n: number) => {
    const { name, how } = doseParts(dose, lang);
    const id = `me-dose-${n}`;
    const later = dose.status === "upcoming";
    const late = dose.status === "missed" && !pickOf(dose);
    const doctor = doctorOf.get(dose.visitId);
    const card = h(
      "article",
      { class: `dose me-dose${later ? " later" : ""}`, "data-id": doseKey(dose), "aria-labelledby": id },
      h(
        "div",
        { class: "row1" },
        h("span", { class: "tm mono" }, istTime(dose.dueAt)),
        h(
          "div",
          { class: "me-med" },
          h("p", { class: "nm", id }, name),
          // A dose whose time has passed says so in small red words on its "how" line, never beside the name.
          how || late
            ? h(
                "p",
                { class: "how" },
                how,
                late
                  ? h("span", { class: how ? "me-missed after" : "me-missed" }, t("me.status.missed"))
                  : null,
              )
            : null,
        ),
      ),
      // A dose for later is a quiet card: its time, its name and how to take it.
      dose.course && !later ? courseLine(dose.course) : null,
    );
    if (!later) {
      const seg = segment({
        values: ANSWERS,
        label: (v) => t(ANSWER_KEY[v]),
        colour: ANSWER_HL,
        picked: pickOf(dose),
        labelledBy: id,
        onPick: (v) => tap(v),
      });
      const tap = answerTap(dose, card, seg.set);
      card.append(seg.el);
    }
    if (!later)
      card.append(
        h(
          "a",
          { class: "src", href: routeHref("visit", { id: dose.visitId }) },
          icon("file"),
          h("span", {}, doctor ? t("me.home.prescribedBy", { who: doctor }) : t("me.home.fromRx")),
        ),
      );
    return card;
  };

  const doses = () => {
    counts.clear();
    if (!today.doses.length)
      return [
        h("div", { class: "sec-h" }, h("h2", {}, t("me.home.today"))),
        h("div", { class: "card me-empty" }, icon("pill"), h("p", {}, t("me.home.none"))),
      ];
    const parts: Part[] = ["morning", "afternoon", "night"];
    let n = 0;
    return parts.flatMap((part) => {
      const list = today.doses.filter((d) => partOf(doseHour(d)) === part);
      if (!list.length) return [];
      const count = h("span", {});
      counts.set(part, count);
      return [
        h("div", { class: "sec-h" }, h("h2", {}, t(PART_KEY[part])), count),
        ...list.map((d) => doseCard(d, n++)),
      ];
    });
  };

  /** How her knee is today: asked once a day, her answer shown once given. */
  const feelingPart = () => {
    if (!thread) return null;
    const seg = segment({
      values: FEELINGS,
      label: (v) => tp(`feeling.${v}`),
      colour: FEELING_HL,
      picked: feeling,
      labelledBy: "me-feel-h",
      onPick: (v) => {
        if (v === feeling) return;
        const prev = feeling;
        feeling = v;
        seg.set(v);
        navigator.vibrate?.(8);
        ctx
          .api("POST", `/me/patients/${pid}/feelings`, { feeling: v, method: "tap" })
          .then(() => toast(tp("feeling.today", { feeling: tp(`feeling.${v}`) })))
          .catch((err: unknown) => {
            feeling = prev;
            seg.set(prev);
            toast(errorText(err, t), { tone: "danger" });
          });
      },
    });
    return h(
      "section",
      { class: "me-feel", "aria-labelledby": "me-feel-h" },
      h("div", { class: "sec-h" }, h("h2", { id: "me-feel-h" }, t(FEEL_ASK[thread.feeling.ask]))),
      h("div", { class: "card" }, seg.el),
    );
  };

  const visitCard = (f: FollowUpDue) =>
    h(
      "a",
      { class: "card visit-card", href: routeHref("visit", { id: f.visitId }), "data-grow": "" },
      whenTile(f.date, lang),
      h(
        "span",
        { class: "vc" },
        h("b", {}, f.doctor ?? t("label.a_doctor")),
        h("span", { class: "visually-hidden" }, labelDate(f.date, lang)),
        f.hospital || f.condition ? h("span", {}, f.hospital ?? f.condition) : null,
      ),
    );

  const greeting = () => {
    const title = self
      ? t(GREETING[partOf(Number(istTime(today.now).slice(0, 2)))], { name: patient.firstName })
      : t("me.home.todayFor", { name: patient.firstName });
    return h(
      "header",
      { class: "greet", "data-bar-title": t("me.home.today") },
      h("h1", { class: reveal ? "reveal" : null }, reveal ? words(title, 0, 55) : title),
      lead,
      self
        ? null
        : h(
            "p",
            { class: "me-family" },
            icon("family"),
            h("span", {}, t("me.profiles.shared", { relation: relationText(patient.relation, t) })),
          ),
      note,
    );
  };

  function draw(): void {
    drawLead();
    replace(
      ctx.el,
      greeting(),
      h("div", { "data-replies": "" }),
      h("section", { id: "me-today", "aria-label": t("me.home.today") }, doses()),
      feelingPart(),
      today.followUps.length
        ? h(
            "section",
            { "aria-labelledby": "me-next-h" },
            h("div", { class: "sec-h" }, h("h2", { id: "me-next-h" }, t("me.home.nextVisit"))),
            h("div", { class: "me-list" }, today.followUps.map(visitCard)),
          )
        : null,
      banner(t),
    );
    drawCounts();
    reveal = false;
    void import("./replies-chip.ts").then((m) => m.mountRepliesChip(ctx)); // "Dr X replied"
  }

  draw();

  // Said once on opening, per tab, profile and day.
  const said = `${SAID_KEY}.${patient.patientId}.${istDay(Date.parse(today.now))}`;
  if (today.doses.some(toMark) && !store(said) && mayAutoSpeak()) {
    store(said, "1");
    await sayToday();
  }
}
