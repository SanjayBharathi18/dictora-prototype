import { AI_TIMEOUT_MS, ApiErr } from "../../lib/api.ts";
import { h, icon, replace, type IconName } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { cleanLast4, confirmPrompt, LAST4_RE, SCHEMES, type CardDraft } from "../../../shared/cover/page.ts";
import { dateText } from "../../../shared/cover/format.ts";
import { istDay } from "../../../shared/time/days.ts";
import type {
  CardInput,
  CoverCard,
  CoverStart,
  ParseResult,
  ReadCardResult,
} from "../../../shared/schemas/cover.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText, isCancel } from "../errors.ts";
import { relationText } from "../relations.ts";
import { statusLine, type Listen, type Status } from "./cover-voice.ts";
import { choiceRow, contextRow, openSheet } from "./nearby-cards.ts";

/** A card photo's base64 stays under the 64 KB body limit of `/api/me`, with room for the JSON around it. */
const PHOTO_MAX_B64 = 60_000;

/** How each way of giving the card shows. */
const METHOD_ICON: Record<CoverCard["method"], IconName> = {
  photo: "camera",
  voice: "mic",
  tap: "check",
  demo_card: "cover",
};

/** What the card row gets from the cover page. */
type CardPage = {
  ctx: ViewCtx;
  /** `/me/patients/:pid/cover`. */
  base: string;
  start: CoverStart;
  /** Wraps a click's work: an error shows as a toast. */
  guard: (fn: () => Promise<unknown>) => () => void;
  /** Draws the page again with the same picks. */
  go: () => void;
  listen: Listen;
  /** The screen's root, where the sheet opens. */
  root: HTMLElement;
};

/**
 * Her card on `#/cover`: a row of the question card that opens a sheet. A saved card shows there
 * with how it was given, who confirmed it and when, and Change or Remove. Otherwise the ways to give one, in
 * order: the demo card, a photo (read once, then dropped), saying it, or a tap on the scheme with the last 4
 * typed. Saved only after her yes, said or tapped. `byVoice` asks for the card by voice, for "Ask by
 * voice, step by step".
 */
export function coverCard(page: CardPage): { row: HTMLElement; byVoice: (st: Status) => Promise<boolean> } {
  const { ctx, base, start, guard, go, listen, root } = page;
  const { t, lang } = ctx;
  // P3's own keys go through `tr`; `src/me/views/cover.test.ts` checks them against the p3 dictionary.
  const tr = t;
  const cardStatus = statusLine();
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
    id: "p3-last4",
    class: "sv-input mono",
    type: "text",
    name: "last4",
    maxlength: 4,
    autocomplete: "off",
    autocapitalize: "characters",
    spellcheck: "false",
    inputmode: "text",
  });
  const last4Error = h("p", { class: "sv-error", role: "alert" });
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

  /** The ways to give the card: the first one there is leads. */
  const capture = () => {
    const demo = start.demoCard;
    const lead = demo ? "demo" : start.readCard ? "photo" : "voice";
    const cls = (way: string) => (way === lead ? "btn primary lg block" : "btn lg block");
    return h(
      "div",
      { class: "cov-capture" },
      demo
        ? h(
            "div",
            { class: "cov-way" },
            h(
              "button",
              {
                class: cls("demo"),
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
              icon("cover"),
              tr("p3.card.demo"),
            ),
            h(
              "p",
              { class: "src" },
              tr("p3.card.demoNote", { scheme: tr(`p3.scheme.${demo.scheme}`), last4: demo.last4 }),
            ),
          )
        : null,
      start.readCard
        ? h(
            "div",
            { class: "cov-way" },
            h(
              "button",
              { class: cls("photo"), type: "button", onclick: () => photo.click() },
              icon("camera"),
              tr("p3.card.photo"),
            ),
            h("p", { class: "src" }, icon("lock"), tr("p3.card.photoNote")),
            photo,
          )
        : null,
      h(
        "button",
        {
          class: cls("voice"),
          type: "button",
          onclick: guard(async () => {
            if (await cardByVoice(cardStatus)) go();
          }),
        },
        icon("mic"),
        tr("p3.card.say"),
      ),
      cardStatus.el,
      h(
        "details",
        { class: "cov-tap" },
        h("summary", {}, tr("p3.card.tap"), icon("expand")),
        h(
          "div",
          { class: "cov-tap-in" },
          h("label", { class: "cov-field", for: "p3-last4" }, tr("p3.card.last4")),
          last4,
          last4Error,
          h(
            "div",
            { class: "sv-choices", role: "group", "aria-label": tr("p3.card.tap") },
            SCHEMES.map((s) => choiceRow(tr(`p3.scheme.${s}`), null, false, tapScheme(s))),
          ),
        ),
      ),
    );
  };

  const byText = (c: CoverCard): string =>
    c.by.you
      ? tr("p3.card.byYou")
      : c.by.role === "self"
        ? tr("p3.card.bySelf", { name: ctx.patient.name })
        : c.by.role === "family"
          ? tr("p3.card.byFamily", { relation: relationText(c.by.relation, t) })
          : tr("p3.card.byOther");
  /** Who read it, honestly (docs/safety.md): demo data, live AI or the rules; a tap needs no badge. */
  const modeBadge = (c: CoverCard) =>
    c.demo || c.mode === "demo"
      ? h("span", { class: "badge" }, t("me.badge.demo"))
      : c.mode === "live"
        ? h("span", { class: "badge ai" }, t("me.badge.live"))
        : c.mode === "rules"
          ? h("span", { class: "badge" }, t("me.badge.rules"))
          : null;
  const savedCard = (c: CoverCard, change: () => void) =>
    h(
      "div",
      { class: "cov-saved", "data-card": c.scheme },
      h(
        "div",
        { class: "sv-row1 cov-saved-card" },
        h("span", { class: "sv-ri" }, icon("cover")),
        h(
          "div",
          { class: "sv-who" },
          h("p", { class: "sv-nm" }, tr(`p3.scheme.${c.scheme}`)),
          c.last4 ? h("p", { class: "sv-how mono" }, tr("p3.card.ending", { last4: c.last4 })) : null,
          c.nameOnCard ? h("p", { class: "sv-how" }, c.nameOnCard) : null,
        ),
      ),
      h(
        "ul",
        { class: "cov-prov" },
        h(
          "li",
          {},
          icon(METHOD_ICON[c.method]),
          h("span", {}, tr(`p3.card.method.${c.method}`)),
          modeBadge(c),
        ),
        h("li", {}, icon("person"), h("span", {}, byText(c))),
        h(
          "li",
          {},
          icon(c.confirmMethod === "voice" ? "mic" : "check"),
          h(
            "span",
            {},
            tr(c.confirmMethod === "voice" ? "p3.card.confirmedVoice" : "p3.card.confirmedTap", {
              date: dateText(istDay(c.confirmedAt), lang),
            }),
          ),
        ),
      ),
      h(
        "div",
        { class: "cov-acts" },
        h("button", { class: "btn", type: "button", onclick: change }, icon("pencil"), tr("p3.card.change")),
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

  const saved = start.card;
  const openCard = () => {
    const body = h("div", { class: "cov-card-body" });
    const draw = (changing: boolean) =>
      replace(body, saved && !changing ? savedCard(saved, () => draw(true)) : capture());
    draw(false);
    openSheet(
      root,
      { title: tr("p3.card.title"), close: t("me.close"), sub: saved ? null : tr("p3.card.none") },
      body,
    );
  };
  const row = contextRow(
    "cover",
    tr("p3.card.title"),
    saved ? tr(`p3.scheme.${saved.scheme}`) : tr("p3.card.add"),
    openCard,
    saved?.last4 ? h("span", { class: "mono" }, tr("p3.card.ending", { last4: saved.last4 })) : null,
  );
  return { row, byVoice: cardByVoice };
}

/**
 * Shrinks a card photo to a JPEG whose base64 fits `PHOTO_MAX_B64`: lower quality first, then a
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
