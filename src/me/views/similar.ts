import { ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { canSpeak, speak, stopSpeaking, type SpeakResult } from "../../voice/speak.ts";
import { nativeName } from "../../../shared/i18n/languages.ts";
import { t as translate, type Vars } from "../../../shared/i18n/t.ts";
import type { P5Key } from "../../../shared/i18n/ui/p5.ts";
import { procedureById } from "../../../shared/record/procedures.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type { SourceLabel } from "../../../shared/schemas/platform.ts";
import type {
  FeatureRow,
  Interval,
  ProgressPoint,
  ShownCase,
  Since,
  SimilarResult,
} from "../../../shared/schemas/similar.ts";
import { caseSpeech, phraseText, spokenText, summaryPhrase } from "../../../shared/similar/explain.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { LABEL_CHIP } from "./record.ts";

/**
 * `#/similar` (CH-15, P5 · patients like this one): how past patients like her recovered after the operation
 * planned in her notes, at one hospital. De-identified, consented, and shown only for groups of k or more
 * (C20); "Demo data: synthetic patients" on every state (C9). Her yes to a one-time notice comes first, said
 * or tapped, by her or recorded by family (C4); she can stop with one tap.
 *
 *   notice ─yes─▶ ok: summary, Play, up to 8 cases (% similar, like you / different, progress), her details
 *          └no──▶ declined (change the answer)      too few at {hospital}: the reason only
 *   no operation planned · no hospital · under 18: one line each
 *
 * Every line is a fixed `p5.*` phrase in her language and Play says the same phrases (platform.md §4.5);
 * `?hospital=` and `?procedure=` keep her picks. Keys go through `p()`, typed by `P5Key`, so the compiler
 * checks each one.
 */

const INTERVALS: readonly Interval[] = ["2w", "6w", "3m", "1y"];
const MEASURES: readonly P5Key[] = [
  "p5.measure.walking",
  "p5.measure.pain",
  "p5.measure.stairs",
  "p5.measure.daily",
];
const SINCE: Record<Since, P5Key> = { "6m": "p5.since.6m", "1y": "p5.since.1y", "6m+": "p5.since.6mPlus" };
/** A progress point not reached yet, or not shown. */
const DASH = "—";

type P = (key: P5Key, vars?: Vars) => string;

/** The browser lets a page speak only after a tap on it (BUG-037); until then the notice waits for one. */
function mayAutoSpeak(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : false;
}

/** One point after surgery in words: walking, pain, stairs, daily activities. */
function progressCells(pt: ProgressPoint | undefined, p: P): string[] {
  return [
    pt?.walking ? p(`p5.walking.${pt.walking}`) : DASH,
    pt?.pain ? p(`p5.pain.${pt.pain}`) : DASH,
    pt?.stairs ? p(`p5.stairs.${pt.stairs}`) : DASH,
    pt?.daily ? p(`p5.daily.${pt.daily}`) : DASH,
  ];
}

const procedureName = (id: string, lang: LangCode) => procedureById(id)?.names[lang] ?? id;

const labelChip = (label: SourceLabel) =>
  h("span", { class: `chip ${LABEL_CHIP[label.key]}` }, icon("shield"), label.text);

/** Her result; null after a link to a hospital or operation she can't pick sent her to the usual one. */
async function load(ctx: ViewCtx, p: P): Promise<SimilarResult | null> {
  const hospital = ctx.params["hospital"] ?? "";
  const procedure = ctx.params["procedure"] ?? "";
  const q = new URLSearchParams({ lang: ctx.lang });
  if (hospital) q.set("hospitalId", hospital);
  if (procedure) q.set("procedure", procedure);
  const pid = encodeURIComponent(ctx.patient.patientId);
  try {
    return await ctx.api<SimilarResult>("GET", `/me/patients/${pid}/similar?${q.toString()}`);
  } catch (err) {
    if ((hospital || procedure) && err instanceof ApiErr && (err.status === 400 || err.status === 404)) {
      toast(p("p5.notFound"), { tone: "warn" });
      ctx.go("similar");
      return null;
    }
    throw err;
  }
}

export async function render(ctx: ViewCtx): Promise<void> {
  const { lang, patient } = ctx;
  const p: P = (key, vars) => ctx.t(key, vars);
  /** The same phrases in another language: hers, when family reads the app in theirs. */
  const pIn =
    (l: LangCode): P =>
    (key, vars) =>
      translate(key, l, vars);
  const r = await load(ctx, p);
  if (!r) return;
  const pid = encodeURIComponent(patient.patientId);
  const { hospital, procedure: planned } = r;
  const procedure = planned ? procedureName(planned.id, lang) : "";
  const note = h("p", { class: "muted", role: "status" });
  const error = h("p", { class: "error-text", role: "alert" });

  // --- Voice: Play says fixed phrases only; Stop ends it.
  const stop = h(
    "button",
    { class: "btn ghost", type: "button", hidden: true, onclick: () => stopSpeaking() },
    icon("stop"),
    ctx.t("me.home.stop"),
  );
  const say = async (text: string, l: LangCode = lang) => {
    note.textContent = ctx.t("me.speaking");
    stop.hidden = false;
    const res: SpeakResult = l === lang ? await ctx.speak(text) : await speak(text, l, { rate: 0.9 });
    stop.hidden = true;
    note.textContent = res.blocked
      ? ctx.t("me.soundBlocked")
      : res.spoken || res.stopped
        ? ""
        : ctx.t("me.noVoice");
  };
  const playButton = (text: string) =>
    h("button", { class: "btn", type: "button", onclick: () => void say(text) }, icon("play"), p("p5.play"));

  // --- Her answer to the notice (C4): said or tapped; one tap stops it again.
  let busy = false;
  const save = async (answer: "yes" | "no", method: "voice" | "tap", heard: string | null, done: string) => {
    if (busy) return;
    busy = true;
    error.textContent = "";
    try {
      await ctx.api("POST", `/me/patients/${pid}/similar/notice`, { answer, method, heard, language: lang });
      toast(done);
      await render(ctx);
    } catch (err) {
      error.textContent = errorText(err, ctx.t);
    } finally {
      busy = false;
    }
  };
  const noticeText = p("p5.notice.text", { procedure, k: r.k });
  const askNotice = async () => {
    error.textContent = "";
    const res = await ctx.askYesNo(noticeText, { title: p("p5.notice.title") });
    if (!res.answer) {
      note.textContent = p("p5.notice.none");
      return;
    }
    await save(res.answer, res.method, res.heard?.slice(0, 500) ?? null, ctx.t("me.saved"));
  };

  // --- Pieces
  const labels = h(
    "div",
    { class: "chips" },
    r.labels.demo || ctx.cfg.demo
      ? h("span", { class: "chip warn" }, icon("info"), p("p5.label.demo"))
      : null,
    h("span", { class: "chip info" }, icon("shield"), p("p5.label.deid", { k: r.k })),
  );

  const picker = (label: string, value: string, options: [string, string][], onPick: (v: string) => void) => {
    const select = h(
      "select",
      { class: "text" },
      options.map(([v, text]) => h("option", { value: v, selected: v === value }, text)),
    );
    select.addEventListener("change", () => onPick(select.value));
    return h("label", { class: "field" }, label, select);
  };

  const pickers = () => {
    if (!hospital || !planned || (r.status !== "ok" && r.status !== "too_few")) return null;
    const hospitals: [string, string][] = r.hospitals.map((x) => [x.id, x.name]);
    if (!hospitals.some(([id]) => id === hospital.id)) hospitals.unshift([hospital.id, hospital.name]);
    const procedures: [string, string][] = r.procedures.map((x) => [x.id, procedureName(x.id, lang)]);
    return h(
      "div",
      { class: "row" },
      procedures.length > 1
        ? picker(p("p5.procedure"), planned.id, procedures, (id) => ctx.go("similar", { procedure: id }))
        : null,
      hospitals.length > 1
        ? picker(p("p5.hospital"), hospital.id, hospitals, (id) =>
            ctx.go("similar", { procedure: planned.id, hospital: id }),
          )
        : null,
    );
  };

  // Which hospital and operation, and where the operation comes from in her record (C19).
  const about = () =>
    hospital && planned
      ? h(
          "section",
          { class: "card stack", "aria-labelledby": "p5-about" },
          h("h2", { id: "p5-about" }, p("p5.subtitle", { hospital: hospital.name, procedure })),
          planned.from === "record"
            ? h(
                "p",
                { class: "small" },
                p("p5.planned"),
                " ",
                planned.label ? labelChip(planned.label) : null,
                planned.sourceText ? h("span", { class: "muted" }, ` “${planned.sourceText}”`) : null,
              )
            : null,
          hospital.from === "planning_visit" || hospital.from === "has_cases"
            ? h("p", { class: "small muted" }, p(`p5.from.${hospital.from}`))
            : null,
          pickers(),
        )
      : null;

  const message = (text: string, ...more: (Node | null)[]) =>
    h(
      "section",
      { class: "card stack" },
      h("p", { class: "me-what" }, text),
      h("div", { class: "row" }, playButton(text), stop),
      ...more,
      note,
      error,
    );

  const noticeCard = () =>
    h(
      "section",
      { class: "card stack", "aria-labelledby": "p5-notice" },
      h("h2", { id: "p5-notice" }, icon("shield"), " ", p("p5.notice.title")),
      h("p", {}, noticeText),
      patient.role === "self"
        ? null
        : h("p", { class: "small muted" }, p("p5.notice.family", { name: patient.firstName })),
      h(
        "button",
        { class: "btn primary lg", type: "button", onclick: () => void askNotice() },
        icon("volume"),
        p("p5.notice.hear"),
      ),
      h(
        "div",
        { class: "me-yesno" },
        h(
          "button",
          {
            class: "btn primary xl",
            type: "button",
            onclick: () => void save("yes", "tap", null, ctx.t("me.saved")),
          },
          icon("check"),
          ctx.t("me.yesno.yes"),
        ),
        h(
          "button",
          { class: "btn xl", type: "button", onclick: () => void save("no", "tap", null, ctx.t("me.saved")) },
          icon("x"),
          ctx.t("me.yesno.no"),
        ),
      ),
      note,
      error,
    );

  // What Play says: the heading, the summary, the first cases, then "not advice" (C16).
  const spoken = (l: LangCode) => {
    const pl = pIn(l);
    const intro =
      hospital && planned
        ? pl("p5.subtitle", { hospital: hospital.name, procedure: procedureName(planned.id, l) })
        : "";
    return `${spokenText({ intro, summary: r.summary, cases: r.cases }, l)} ${pl("p5.notAdvice")}`;
  };

  const summaryCard = () => {
    const her = patient.language;
    return h(
      "section",
      { class: "card stack", "aria-labelledby": "p5-summary" },
      h(
        "p",
        { class: "me-what", id: "p5-summary" },
        r.summary ? phraseText(summaryPhrase(r.summary), lang) : "",
      ),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "btn primary play-big", type: "button", onclick: () => void say(spoken(lang)) },
          icon("play"),
          p("p5.play"),
        ),
        her === lang
          ? null
          : h(
              "button",
              { class: "btn lg", type: "button", onclick: () => void say(spoken(her), her) },
              icon("volume"),
              p("p5.playIn", { language: nativeName(her) }),
            ),
        stop,
      ),
      note,
      h("p", { class: "small muted" }, p("p5.notAdvice")),
    );
  };

  const list = (c: ShownCase["matches"]) => c.map((x) => phraseText(x, lang)).join(", ");

  const caseCard = (c: ShownCase) => {
    const id = `p5-case-${c.n}`;
    const rows = INTERVALS.map((at) => ({
      at,
      cells: progressCells(
        c.progress.find((x) => x.at === at),
        p,
      ),
    }));
    return h(
      "article",
      { class: "card stack", "aria-labelledby": id, "data-id": id },
      h(
        "div",
        { class: "row between" },
        h("h3", { id }, p("p5.case", { n: c.n })),
        h("span", { class: "chip done" }, p("p5.similar", { pct: c.similarity })),
      ),
      h("div", { class: "chips" }, h("span", { class: "chip" }, icon("clock"), p(SINCE[c.since]))),
      c.matches.length ? h("p", {}, h("strong", {}, p("p5.like")), ": ", list(c.matches)) : null,
      c.differs.length ? h("p", {}, h("strong", {}, p("p5.different")), ": ", list(c.differs)) : null,
      h(
        "table",
        { class: "data" },
        h("caption", { class: "visually-hidden" }, p("p5.progress")),
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", { scope: "col" }, p("p5.when")),
            MEASURES.map((m) => h("th", { scope: "col" }, p(m))),
          ),
        ),
        h(
          "tbody",
          {},
          rows.map((row) =>
            h(
              "tr",
              {},
              h("th", { scope: "row" }, p(`p5.at.${row.at}`)),
              row.cells.map((v) => h("td", {}, v)),
            ),
          ),
        ),
      ),
      rows.some((row) => row.cells.includes(DASH)) ? h("p", { class: "small muted" }, p("p5.dash")) : null,
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "btn sm", type: "button", onclick: () => void say(caseSpeech(c, lang)) },
          icon("volume"),
          p("p5.playCase", { n: c.n }),
        ),
      ),
    );
  };

  const casesSection = () =>
    r.view === "summary"
      ? h("p", { class: "muted" }, p("p5.summaryOnly"))
      : h(
          "section",
          { class: "stack", "aria-labelledby": "p5-cases" },
          h("h2", { id: "p5-cases" }, icon("users"), " ", p("p5.casesTitle")),
          r.summary
            ? h("p", { class: "muted" }, p("p5.showing", { m: r.cases.length, n: r.summary.n }))
            : null,
          r.cases.map(caseCard),
        );

  const detail = (row: FeatureRow) =>
    h(
      "li",
      {},
      h("strong", {}, p(`p5.feat.${row.feature}`)),
      ": ",
      row.phrase ? phraseText(row.phrase, lang) : h("span", { class: "muted" }, p("p5.notInRecord")),
      row.source
        ? h(
            "p",
            { class: "small" },
            row.source.kind === "profile"
              ? h("span", { class: "chip" }, p("p5.src.profile"))
              : row.source.label
                ? labelChip(row.source.label)
                : h("span", { class: "chip" }, p("p5.src.record")),
            row.source.quote ? h("span", { class: "muted" }, ` “${row.source.quote}”`) : null,
          )
        : null,
    );

  const detailsCard = () =>
    h(
      "section",
      { class: "card stack", "aria-labelledby": "p5-details" },
      h("h2", { id: "p5-details" }, icon("clipboard"), " ", p("p5.yourDetails")),
      h("ul", { class: "me-lines" }, r.features.map(detail)),
      h("p", { class: "small muted" }, icon("pill"), " ", p("p5.noMedicines")),
    );

  const content = (): (Node | null)[] => {
    switch (r.status) {
      case "notice_required":
      case "notice_pending":
        return [about(), noticeCard()];
      case "declined":
        return [
          message(
            p("p5.declined"),
            h(
              "button",
              { class: "btn primary", type: "button", onclick: () => void askNotice() },
              icon("check"),
              p("p5.change"),
            ),
          ),
        ];
      case "no_procedure":
        return [message(p("p5.noProcedure"))];
      case "no_hospital":
        return [message(p("p5.noHospital"))];
      case "too_few":
        return [about(), message(p("p5.tooFew", { k: r.k, hospital: hospital?.name ?? "" }))];
      case "excluded":
        return [message(p("p5.excluded"))];
      case "ok":
        return [
          about(),
          summaryCard(),
          r.someHidden
            ? h("p", { class: "small muted" }, icon("shield"), " ", p("p5.someHidden", { k: r.k }))
            : null,
          casesSection(),
          detailsCard(),
          h(
            "div",
            { class: "row" },
            h(
              "button",
              {
                class: "btn ghost",
                type: "button",
                onclick: () => void save("no", "tap", null, p("p5.withdrawn")),
              },
              icon("x"),
              p("p5.withdraw"),
            ),
          ),
          error,
        ];
    }
  };

  replace(ctx.el, h("h1", {}, icon("handshake"), " ", ctx.t("me.tile.similar")), labels, content());

  if (r.status === "notice_required" && mayAutoSpeak()) void askNotice();
  else if (r.status === "ok" && !(await canSpeak(lang))) note.textContent = ctx.t("me.noVoice");
}
