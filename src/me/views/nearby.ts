import { ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { canSpeak, mayAutoSpeak } from "../../voice/speak.ts";
import type { Vars } from "../../../shared/i18n/t.ts";
import type { NearbyResponse } from "../../../shared/schemas/nearby.ts";
import type { ViewCtx } from "../ctx.ts";
import { contextRow, nearbyCards, openSheet } from "./nearby-cards.ts";
import { homePincode } from "./nearby-home.ts";

/**
 * `#/nearby` (P1): pharmacies near her home that may have her medicines. The best match leads, said in
 * her language through fixed phrases (names stay as written). Her home pincode, her prescription and, after
 * surgery, PM-JAY's medicines are rows of one card, each opening a sheet. Then the places that have every item
 * (nearest first) and those with the most, each a card with its distance, its stock against her list, one pack
 * of each with real prices and their sources, Call, Directions and Send prescription. Stock is demo data, and
 * every card says so.
 */

/** The best match was said once on opening: per tab, profile, prescription and language. */
const SAID_KEY = "dictora:p1.said";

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
  const root = h("div", { class: "sv nb" });
  const reload = () => render(ctx);
  const { rxRow, list, bestMatch } = nearbyCards(ctx, p1, data, root);
  const home = homePincode(ctx, p1, data.home, reload, root);
  const { status } = data;

  // The best match, as the lead, with Listen beside it.
  const note = h("p", { class: "nb-note-say", role: "status" });
  const listen = h(
    "button",
    { class: "icon-btn nb-listen", type: "button", "aria-label": p1("play"), title: p1("play") },
    icon("volume"),
  );
  const say = async () => {
    listen.classList.add("on");
    note.textContent = t("me.speaking");
    const r = await ctx.speak(bestMatch());
    listen.classList.remove("on");
    note.textContent = r.blocked ? t("me.soundBlocked") : !r.spoken && !r.stopped ? t("me.noVoice") : "";
  };
  listen.addEventListener("click", () => void say());

  const statusText =
    status === "ok"
      ? null
      : status === "unknown_pincode"
        ? p1("status.unknown_pincode", { pincode: data.home.pincode ?? "" })
        : status === "none_near"
          ? p1("status.none_near", { pincode: data.home.pincode ?? "", km: data.maxKm })
          : p1(`status.${status}`);
  // No pincode yet, or one the demo has no data for: the form is the screen's one action.
  const askPincode = status === "no_home" || status === "unknown_pincode";
  const complete = data.pharmacies.filter((p) => p.complete);
  const partial = data.pharmacies.filter((p) => !p.complete);
  // PM-JAY (after surgery under the scheme, the first 15 days of medicines are in the package): one row, the
  // full sentence and its source in a sheet.
  const pmjay = data.pmjay;
  const pmjayRow = pmjay
    ? contextRow("cover", p1("pmjay.label"), p1("pmjay.row"), () =>
        openSheet(
          root,
          { title: p1("pmjay.label"), close: t("me.close") },
          h("p", { class: "nb-pmjay" }, pmjay.text),
          h(
            "a",
            { class: "src", href: pmjay.url, target: "_blank", rel: "noopener" },
            icon("open"),
            pmjay.source,
          ),
        ),
      )
    : null;
  const rows = [askPincode ? null : home.row(), rxRow(), pmjayRow].filter(
    (r): r is HTMLElement => r !== null,
  );

  replace(
    root,
    h(
      "header",
      { class: "sv-head" },
      h("h1", {}, t("me.tile.nearby")),
      status === "ok"
        ? h("div", { class: "nb-lead" }, h("p", { class: "sv-lead" }, bestMatch()), listen)
        : null,
      status === "ok" ? note : null,
    ),
    askPincode
      ? h(
          "section",
          { class: "sv-card nb-ask", "aria-labelledby": "p1-home-h" },
          h("h2", { id: "p1-home-h" }, p1("home.title")),
          h("p", { class: "nb-status-text", role: "status" }, statusText),
          home.form(),
        )
      : null,
    rows.length ? h("div", { class: "sv-rows" }, rows) : null,
    !askPincode && statusText ? h("p", { class: "sv-empty", role: "status" }, statusText) : null,
    status === "ok"
      ? [
          list("p1-all", p1("list.all", { n: data.items.length }), complete, p1("list.noneAll")),
          partial.length ? list("p1-some", p1("list.some"), partial, null) : null,
        ]
      : null,
    h(
      "footer",
      { class: "sv-foot" },
      h("p", {}, p1("note.stock")),
      h(
        "details",
        {},
        h("summary", {}, p1("about"), icon("expand")),
        h(
          "div",
          { class: "sv-foot-in" },
          status === "ok" ? h("p", {}, data.labels.distance) : null,
          data.attribution.map((a) => h("p", {}, a)),
        ),
      ),
    ),
  );
  replace(ctx.el, root);

  if (status !== "ok") return;
  // With no voice for her language the screen stays quiet; tapping the speaker says why (`say`).
  if (
    (await canSpeak(lang)) &&
    mayAutoSpeak() &&
    once(`${SAID_KEY}.${patient.patientId}.${data.visit?.id ?? ""}.${lang}`)
  )
    await say();
}
