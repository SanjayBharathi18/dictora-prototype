import { AI_TIMEOUT_MS, ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { listenOnce, speechRecognitionAvailable } from "../../voice/webspeech.ts";
import { listenOnceCloud } from "../../voice/cloud.ts";
import { stopSpeaking } from "../../voice/speak.ts";
import {
  cleanLast4,
  confirmPrompt,
  coverQuery,
  LAST4_RE,
  procedureChoice,
  SCHEMES,
  type CardDraft,
} from "../../../shared/cover/page.ts";
import { dateText } from "../../../shared/cover/format.ts";
import { istDay } from "../../../shared/time/days.ts";
import type {
  CardInput,
  ChecklistItem,
  CoverAnswer,
  CoverCard,
  CoverLine,
  CoverResult,
  CoverStart,
  DraftRequest,
  FactOut,
  ParseResult,
  ReadCardResult,
  RecordRef,
} from "../../../shared/schemas/cover.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText, isCancel } from "../errors.ts";
import { relationText } from "../relations.ts";
import { routeHref } from "../router.ts";
import { LABEL_CHIP } from "./record.ts";

/** How long the mic stays open for an operation or a card. */
const LISTEN_MS = 8000;
/** A card photo's base64 stays under the 64 KB body limit of `/api/me`, with room for the JSON around it. */
const PHOTO_MAX_B64 = 60_000;

type Status = { el: HTMLElement; say: (text: string) => void };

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
  const status = (): Status => {
    const el = h("p", { class: "muted", role: "status" });
    return { el, say: (text) => replace(el, text) };
  };

  // ---- Voice: say the question, then listen once in her language (never both at once, code rule 7).
  let mic: AbortController | null = null;
  const listen = async (prompt: string, st: Status): Promise<string | null> => {
    mic?.abort();
    const ctl = new AbortController();
    mic = ctl;
    st.say(t("me.speaking"));
    await ctx.speak(prompt);
    if (ctl.signal.aborted || !ctx.el.isConnected) return null;
    stopSpeaking();
    const heard = await hear(ctx, ctl.signal, (phase) =>
      st.say(phase === "listening" ? tr("p3.voice.listening") : t("me.yesno.processing")),
    );
    if (mic === ctl) mic = null;
    if (ctl.signal.aborted) return null;
    if (heard.noMic || !heard.text) {
      st.say(tr(heard.noMic ? "p3.voice.noMic" : "p3.voice.unclear"));
      return null;
    }
    st.say(t("me.yesno.heard", { text: heard.text }));
    return heard.text;
  };

  // ---- 1. The hospital: a list, or yes/no for each one by voice.
  const hospitalStatus = status();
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
  const procStatus = status();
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
  const cardStatus = status();
  const saveCard = async (c: CardDraft): Promise<boolean> => {
    const r = await ctx.askYesNo(confirmPrompt(c, tr), { title: tr("p3.card.confirmTitle") });
    if (r.answer !== "yes") {
      if (r.answer === "no") cardStatus.say(tr("p3.card.notSaved"));
      return false;
    }
    const none = c.scheme === "none";
    const input: CardInput = {
      scheme: c.scheme,
      last4: none ? null : c.last4,
      nameOnCard: none ? null : c.nameOnCard?.trim().slice(0, 120) || null,
      method: c.method,
      mode: c.mode,
      confirm: { method: r.method },
    };
    await ctx.api("PUT", `${base}/card`, input);
    toast(t("me.saved"));
    return true;
  };
  const cardByVoice = async (st: Status): Promise<boolean> => {
    const words = await listen(tr("p3.card.prompt"), st);
    if (!words) return false;
    st.say(t("me.yesno.processing"));
    const r = await ctx.api<ParseResult>(
      "POST",
      `${base}/parse`,
      { text: words.slice(0, 300), lang },
      { timeoutMs: AI_TIMEOUT_MS },
    );
    if (!r.scheme) {
      st.say(tr("p3.voice.unclear"));
      return false;
    }
    st.say("");
    return saveCard({
      scheme: r.scheme,
      last4: cleanLast4(r.last4),
      nameOnCard: null,
      method: "voice",
      mode: r.mode === "live" ? "live" : "rules",
    });
  };

  const photo = h("input", {
    type: "file",
    accept: "image/*",
    capture: "environment",
    class: "visually-hidden",
    tabindex: -1,
    "aria-hidden": "true",
  });
  photo.addEventListener(
    "change",
    guard(async () => {
      const file = photo.files?.[0];
      photo.value = "";
      if (!file) return;
      cardStatus.say(tr("p3.card.reading"));
      try {
        const image = await shrinkPhoto(file);
        const r = await ctx.api<ReadCardResult>("POST", `${base}/card/read`, image, {
          timeoutMs: AI_TIMEOUT_MS,
        });
        if (!r.scheme) return cardStatus.say(tr("p3.card.readFailed"));
        cardStatus.say("");
        const saved = await saveCard({
          scheme: r.scheme,
          last4: cleanLast4(r.last4),
          nameOnCard: r.nameOnCard,
          method: "photo",
          mode: "live",
        });
        if (saved) go();
      } catch (err) {
        if (isCancel(err)) return;
        cardStatus.say(
          !(err instanceof ApiErr) || err.code === "read_failed" || err.code === "llm_unavailable"
            ? tr("p3.card.readFailed")
            : errorText(err, t),
        );
      }
    }),
  );

  const last4 = h("input", {
    type: "text",
    name: "last4",
    maxlength: 4,
    autocomplete: "off",
    autocapitalize: "characters",
    spellcheck: "false",
  });
  const last4Error = h("p", { class: "error-text", role: "alert" });
  const tapScheme = (scheme: CardDraft["scheme"]) =>
    guard(async () => {
      const raw = last4.value.trim();
      if (raw && !LAST4_RE.test(raw)) {
        replace(last4Error, tr("p3.card.last4Bad"));
        return last4.focus();
      }
      replace(last4Error);
      const saved = await saveCard({
        scheme,
        last4: scheme === "none" ? null : cleanLast4(raw),
        nameOnCard: null,
        method: "tap",
        mode: "none",
      });
      if (saved) go();
    });

  const demo = start.demoCard;
  const capture = () =>
    h(
      "div",
      { class: "stack" },
      demo
        ? h(
            "div",
            { class: "stack" },
            h(
              "button",
              {
                class: "btn primary lg",
                type: "button",
                onclick: guard(async () => {
                  const saved = await saveCard({
                    scheme: demo.scheme,
                    last4: demo.last4,
                    nameOnCard: demo.nameOnCard,
                    method: "demo_card",
                    mode: "demo",
                  });
                  if (saved) go();
                }),
              },
              icon("shield"),
              tr("p3.card.demo"),
            ),
            h(
              "p",
              { class: "small muted" },
              h("span", { class: "chip" }, t("me.badge.demo")),
              " ",
              tr("p3.card.demoNote", { scheme: tr(`p3.scheme.${demo.scheme}`), last4: demo.last4 }),
            ),
          )
        : null,
      start.readCard
        ? h(
            "div",
            { class: "stack" },
            h(
              "button",
              { class: "btn lg", type: "button", onclick: () => photo.click() },
              icon("upload"),
              tr("p3.card.photo"),
            ),
            h("p", { class: "small muted" }, tr("p3.card.photoNote")),
            photo,
          )
        : null,
      h(
        "div",
        { class: "row" },
        h(
          "button",
          {
            class: "btn lg",
            type: "button",
            onclick: guard(async () => {
              if (await cardByVoice(cardStatus)) go();
            }),
          },
          icon("mic"),
          tr("p3.card.say"),
        ),
      ),
      h("p", { class: "small" }, tr("p3.card.tap")),
      h("label", { class: "field" }, tr("p3.card.last4"), last4),
      last4Error,
      h(
        "div",
        { class: "row" },
        SCHEMES.map((s) =>
          h("button", { class: "btn", type: "button", onclick: tapScheme(s) }, tr(`p3.scheme.${s}`)),
        ),
      ),
    );

  const byText = (c: CoverCard): string =>
    c.by.you
      ? tr("p3.card.byYou")
      : c.by.role === "self"
        ? tr("p3.card.bySelf", { name: ctx.patient.name })
        : c.by.role === "family"
          ? tr("p3.card.byFamily", { relation: relationText(c.by.relation, t) })
          : tr("p3.card.byOther");
  const modeChip = (c: CoverCard) =>
    c.demo || c.mode === "demo"
      ? h("span", { class: "chip" }, t("me.badge.demo"))
      : c.mode === "live"
        ? h("span", { class: "chip ai" }, t("me.badge.live"))
        : c.mode === "rules"
          ? h("span", { class: "chip info" }, t("me.badge.rules"))
          : null;
  const savedCard = (c: CoverCard) =>
    h(
      "div",
      { class: "stack", "data-card": c.scheme },
      h(
        "p",
        {},
        h("strong", {}, tr(`p3.scheme.${c.scheme}`)),
        c.last4 ? ` · ${tr("p3.card.ending", { last4: c.last4 })}` : "",
        c.nameOnCard ? ` · ${c.nameOnCard}` : "",
      ),
      h(
        "div",
        { class: "chips" },
        modeChip(c),
        h("span", { class: "chip" }, icon("check"), tr(`p3.card.method.${c.method}`)),
      ),
      h(
        "p",
        { class: "small muted" },
        byText(c),
        " · ",
        tr(c.confirmMethod === "voice" ? "p3.card.confirmedVoice" : "p3.card.confirmedTap", {
          date: dateText(istDay(c.confirmedAt), lang),
        }),
      ),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "btn", type: "button", onclick: () => drawCard(true) },
          icon("pencil"),
          tr("p3.card.change"),
        ),
        h(
          "button",
          {
            class: "btn ghost",
            type: "button",
            onclick: guard(async () => {
              await ctx.api("POST", `${base}/card/remove`, {});
              toast(tr("p3.card.removed"));
              go();
            }),
          },
          icon("trash"),
          tr("p3.card.remove"),
        ),
      ),
    );
  const cardStep = h("section", { class: "card stack", "data-step": "card" });
  const drawCard = (changing: boolean) =>
    replace(
      cardStep,
      h("h2", {}, "3. ", tr("p3.card.title")),
      start.card && !changing ? savedCard(start.card) : null,
      !start.card ? h("p", { class: "muted" }, tr("p3.card.none")) : null,
      !start.card || changing ? capture() : null,
      cardStatus.el,
    );
  drawCard(false);

  // ---- 4. The answer: Play says it in her language (fixed phrases, numbers as variables, C5).
  const playNote = h("p", { class: "muted", role: "status" });
  const playAnswer = async () => {
    replace(playNote, t("me.speaking"));
    const r = await ctx.speak(res.say.join(" "));
    if (!playNote.isConnected) return;
    replace(playNote, r.blocked ? t("me.soundBlocked") : !r.spoken && !r.stopped ? t("me.noVoice") : "");
  };
  const facts = new Map(res.facts.map((f) => [f.id, f]));

  // ---- Talk me through it: each missing step by voice, then the answer, said.
  const talkStatus = status();
  const talk = async () => {
    const hospital = hospitalId || (await hospitalByVoice());
    if (!hospital) return;
    const procedure =
      res.status === "ok" && res.procedure ? asked || res.procedure.id : await procedureByVoice(talkStatus);
    if (!procedure) return;
    if (!start.card) await cardByVoice(talkStatus);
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
    cardStep,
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
      res.answers.map((a) => answerCard(a)),
      res.eligibility ? answerCard(res.eligibility) : null,
      res.checklist.length ? checklistCard(res.checklist) : null,
      res.draft ? draftCard(res.draft) : null,
      res.caps ? capsCard(res.caps) : null,
      h(
        "p",
        { class: "card", role: "note" },
        icon("info"),
        " ",
        h("strong", {}, res.closing[0] ?? ""),
        " ",
        res.closing.slice(1).join(" "),
      ),
      sourcesCard(res.facts),
      h("p", { class: "small muted" }, tr("p3.legend")),
    ),
  );

  if (ctx.params["play"] === "1") {
    const rest = { ...ctx.params };
    delete rest["play"];
    history.replaceState(null, "", routeHref("cover", rest));
    void playAnswer();
  }

  // ---- The parts of the answer.
  function recordChip(r: RecordRef) {
    return h(
      "span",
      { class: "stack" },
      h("span", { class: `chip ${LABEL_CHIP[r.label.key]}` }, icon("shield"), r.label.text),
      r.quote ? h("span", { class: "small muted" }, `“${r.quote}”`) : null,
    );
  }

  function factChip(f: FactOut) {
    return h(
      "a",
      {
        class: f.tag === "P" ? "chip info" : "chip",
        href: f.sourceUrl,
        target: "_blank",
        rel: "noopener noreferrer",
        title: tr(`p3.tag.${f.tag}`),
      },
      `[${f.tag}] ${f.source} · ${f.dateText}`,
    );
  }

  function lineItem(l: CoverLine) {
    const chips: HTMLElement[] = [];
    for (const id of l.facts) {
      const f = facts.get(id);
      if (f) chips.push(factChip(f));
    }
    if (l.kind === "demo") chips.push(h("span", { class: "chip" }, t("me.badge.demo")));
    if (l.kind === "unknown") chips.push(h("span", { class: "chip warn" }, tr("p3.kind.unknown")));
    return h(
      "li",
      { class: "stack", "data-line": l.key, "data-kind": l.kind },
      h("span", {}, l.text),
      chips.length ? h("span", { class: "chips" }, chips) : null,
      l.record ? recordChip(l.record) : null,
    );
  }

  function answerCard(a: CoverAnswer) {
    return h(
      "article",
      { class: "card stack", "data-answer": a.id },
      h("h3", {}, a.title),
      h("ul", { class: "me-lines" }, a.lines.map(lineItem)),
      h("p", { class: "small muted" }, a.closing.join(" ")),
    );
  }

  function checklistCard(items: readonly ChecklistItem[]) {
    return h(
      "article",
      { class: "card stack", "data-answer": "checklist" },
      h("h3", {}, icon("clipboard"), " ", tr("p3.checklist.title")),
      h(
        "ul",
        { class: "me-lines" },
        items.map((c) =>
          h(
            "li",
            { class: "stack", "data-check": c.id, "data-status": c.status },
            h(
              "span",
              {},
              icon(c.status === "have" ? "checkCircle" : c.status === "missing" ? "x" : "info"),
              " ",
              h("strong", {}, c.label),
              " · ",
              c.statusText,
            ),
            c.detail ? h("span", { class: "small muted" }, c.detail) : null,
            c.record ? recordChip(c.record) : null,
          ),
        ),
      ),
    );
  }

  function draftCard(d: DraftRequest) {
    const print = () => {
      const w = window.open("", "_blank");
      if (!w) return toast(tr("p3.draft.popup"), { tone: "warn" });
      w.document.title = d.title;
      const pre = w.document.createElement("pre");
      pre.style.whiteSpace = "pre-wrap";
      pre.textContent = d.plain;
      w.document.body.append(pre);
      w.focus();
      w.print();
    };
    const copy = guard(async () => {
      await navigator.clipboard.writeText(d.plain);
      toast(tr("p3.draft.copied"));
    });
    return h(
      "details",
      { class: "card", "data-answer": "draft" },
      h("summary", {}, icon("file"), " ", tr("p3.draft.title")),
      h(
        "div",
        { class: "stack" },
        h("p", { class: "small muted" }, tr("p3.draft.note")),
        h(
          "div",
          { class: "stack", lang: "en" },
          h("h3", {}, d.title),
          h("p", {}, d.to),
          h(
            "ul",
            { class: "me-lines" },
            d.lines.map((l) =>
              h(
                "li",
                { class: "stack" },
                h("span", {}, h("strong", {}, l.label), ": ", l.text),
                l.source ? h("span", { class: "small muted" }, l.source) : null,
              ),
            ),
          ),
          h("p", {}, d.request),
          h("p", { class: "small muted" }, d.footer),
        ),
        h(
          "div",
          { class: "row" },
          h(
            "button",
            { class: "btn", type: "button", onclick: print },
            icon("printer"),
            tr("p3.draft.print"),
          ),
          h(
            "button",
            { class: "btn", type: "button", onclick: copy },
            icon("clipboard"),
            tr("p3.draft.copy"),
          ),
        ),
      ),
    );
  }

  function capsCard(caps: NonNullable<CoverResult["caps"]>) {
    return h(
      "details",
      { class: "card", "data-answer": "caps" },
      h("summary", {}, tr("p3.caps.title")),
      h(
        "table",
        { class: "data" },
        h("thead", {}, h("tr", {}, h("th", {}, tr("p3.caps.component")), h("th", {}, tr("p3.caps.cap")))),
        h(
          "tbody",
          {},
          caps.map((c) => h("tr", {}, h("td", {}, c.component), h("td", { class: "num" }, c.cap))),
        ),
      ),
    );
  }

  function sourcesCard(list: readonly FactOut[]) {
    return h(
      "details",
      { class: "card", "data-answer": "sources" },
      h("summary", {}, tr("p3.sources.title", { n: list.length })),
      h(
        "ul",
        { class: "me-lines" },
        list.map((f) =>
          h(
            "li",
            { class: "stack", "data-fact": f.id },
            h("span", { lang: "en" }, f.text),
            h("span", { class: "chips" }, factChip(f)),
          ),
        ),
      ),
    );
  }
}

/** Listens once: cloud speech when the server has it (the browser's on failure), else the browser's. */
async function hear(
  ctx: ViewCtx,
  signal: AbortSignal,
  onPhase: (phase: "listening" | "processing") => void,
): Promise<{ text: string | null; noMic: boolean }> {
  let noMic = false;
  const cloud = ctx.cfg.sttProvider === "cloud";
  if (!cloud && !speechRecognitionAvailable()) return { text: null, noMic: true };
  onPhase("listening");
  if (cloud) {
    let failed = false;
    const r = await listenOnceCloud(ctx.lang, LISTEN_MS, {
      mode: "conversation",
      signal,
      onStatus: () => onPhase("processing"),
      onError: () => (failed = true),
      onMicError: () => (noMic = true),
    });
    if (!failed || signal.aborted || noMic) return { text: r?.text.trim() || null, noMic };
    if (!speechRecognitionAvailable()) return { text: null, noMic: true };
    onPhase("listening");
  }
  const text = await listenOnce(ctx.lang, LISTEN_MS, undefined, signal, () => (noMic = true));
  return { text: text?.trim() || null, noMic };
}

/**
 * Shrinks a card photo to a JPEG whose base64 fits `PHOTO_MAX_B64` (R2.1): lower quality first, then a
 * smaller size. The photo never leaves this page except for the one read.
 */
async function shrinkPhoto(file: File): Promise<{ mime: "image/jpeg"; base64: string }> {
  const bitmap = await createImageBitmap(file);
  try {
    let side = 1600;
    for (let round = 0; round < 8; round++) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.8, 0.65, 0.5]) {
        const base64 = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
        if (base64.length >= 100 && base64.length <= PHOTO_MAX_B64) return { mime: "image/jpeg", base64 };
      }
      side = Math.round(side * 0.75);
    }
  } finally {
    bitmap.close();
  }
  throw new ApiErr(0, "read_failed", "The photo is too large.", "", {});
}
