import { AI_TIMEOUT_MS, ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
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

/** A card photo's base64 stays under the 64 KB body limit of `/api/me`, with room for the JSON around it. */
const PHOTO_MAX_B64 = 60_000;

/** What step 3 gets from the cover page. */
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
};

/**
 * Step 3 of `#/cover`, her card (CH-13.R2): the saved card, or the ways to give one: the demo card, a photo
 * (read once, then dropped), her words, or a tap on the scheme with the last 4 typed. Saved only after her
 * yes, said or tapped (R2.4). `byVoice` asks for the card by voice, for "Talk me through it".
 */
export function coverCard(page: CardPage): { el: HTMLElement; byVoice: (st: Status) => Promise<boolean> } {
  const { ctx, base, start, guard, go, listen } = page;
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
  return { el: cardStep, byVoice: cardByVoice };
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
