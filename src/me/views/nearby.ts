import { ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { canSpeak } from "../../voice/speak.ts";
import type { Vars } from "../../../shared/i18n/t.ts";
import type { NearbyResponse } from "../../../shared/schemas/nearby.ts";
import type { ViewCtx } from "../ctx.ts";
import { nearbyCards } from "./nearby-cards.ts";
import { homeCard } from "./nearby-home.ts";

/**
 * `#/nearby` (CH-14, P1): pharmacies near her home that may have her medicines. Her home pincode (typed, or said
 * and read back before it is saved), her prescription with its source label, then the places that have every
 * item (nearest first) and those with the most, each with real prices and sources, "demo stock", Call, Directions
 * and Send ahead. The best match is said in her language through fixed phrases; names stay as written.
 */

/** The best match was said once on opening: per tab, profile, prescription and language. */
const SAID_KEY = "dictora:p1.said";

/** The browser lets a page speak only after a tap on it; before that, she taps Play (BUG-037). */
function mayAutoSpeak(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : false;
}

function once(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
  } catch {
    /* storage unavailable: say it each time */
  }
  return true;
}

export async function render(ctx: ViewCtx): Promise<void> {
  const { t, lang, patient } = ctx;
  const p1 = (key: string, vars?: Vars) => t(`p1.${key}`, vars);
  const pid = encodeURIComponent(patient.patientId);
  const wanted = ctx.params["visit"] ?? null;

  const load = async (visitId: string | null): Promise<NearbyResponse> => {
    const q = new URLSearchParams({ lang });
    if (visitId) q.set("visitId", visitId);
    try {
      return await ctx.api<NearbyResponse>("GET", `/me/patients/${pid}/nearby?${q}`);
    } catch (err) {
      // An old link to a prescription that is gone: her newest one instead.
      if (visitId && err instanceof ApiErr && err.status === 404) return load(null);
      throw err;
    }
  };

  const data = await load(wanted);
  const reload = () => render(ctx);
  const { rxCard, list, bestMatch } = nearbyCards(ctx, p1, data);

  const pmjayCard = () =>
    data.pmjay
      ? h(
          "section",
          { class: "card stack", role: "note" },
          h("p", {}, icon("info"), " ", data.pmjay.text),
          h(
            "a",
            { class: "small faint", href: data.pmjay.url, target: "_blank", rel: "noopener" },
            data.pmjay.source,
          ),
        )
      : null;

  const note = h("p", { class: "small muted", role: "status" });
  const say = async () => {
    note.textContent = t("me.speaking");
    const r = await ctx.speak(bestMatch());
    note.textContent = r.blocked ? t("me.soundBlocked") : "";
  };

  const status = data.status;
  const statusText =
    status === "ok"
      ? null
      : status === "unknown_pincode"
        ? p1("status.unknown_pincode", { pincode: data.home.pincode ?? "" })
        : status === "none_near"
          ? p1("status.none_near", { pincode: data.home.pincode ?? "", km: data.maxKm })
          : p1(`status.${status}`);
  const complete = data.pharmacies.filter((p) => p.complete);
  const partial = data.pharmacies.filter((p) => !p.complete);

  replace(
    ctx.el,
    h("h1", {}, icon("mapPin"), " ", t("me.tile.nearby")),
    h("p", { class: "muted" }, p1("intro")),
    homeCard(ctx, p1, data.home, reload),
    statusText ? h("p", { class: "card", role: "status" }, statusText) : null,
    rxCard(),
    pmjayCard(),
    status === "ok"
      ? [
          h(
            "button",
            { class: "btn primary play-big", type: "button", onclick: () => void say() },
            icon("play"),
            p1("play"),
          ),
          note,
          list("p1-all", p1("list.all", { n: data.items.length }), complete, p1("list.noneAll")),
          partial.length ? list("p1-some", p1("list.some"), partial, null) : null,
        ]
      : null,
    h(
      "footer",
      { class: "stack small muted" },
      h("p", {}, data.labels.distance),
      h("p", {}, p1("note.stock")),
      data.attribution.map((a) => h("p", { class: "faint" }, a)),
    ),
  );

  if (status !== "ok") return;
  if (!(await canSpeak(lang))) note.textContent = t("me.noVoice");
  else if (mayAutoSpeak() && once(`${SAID_KEY}.${patient.patientId}.${data.visit?.id ?? ""}.${lang}`))
    await say();
}
