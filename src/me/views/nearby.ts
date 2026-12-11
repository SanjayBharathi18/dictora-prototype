import { createElement, Copy, Navigation, Phone, type IconNode } from "lucide";
import { ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { listenOnce, speechRecognitionAvailable } from "../../voice/webspeech.ts";
import { listenOnceCloud } from "../../voice/cloud.ts";
import { canSpeak, stopSpeaking } from "../../voice/speak.ts";
import { pincodeFromSpeech, spokenDigits, typedPincode } from "../../../shared/nearby/pincode.ts";
import { sendAheadText, smsLink, whatsappLink } from "../../../shared/nearby/send-ahead.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type { Vars } from "../../../shared/i18n/t.ts";
import type {
  Home,
  NearbyItem,
  NearbyPharmacy,
  NearbyResponse,
  PharmacyItem,
  PriceRef,
} from "../../../shared/schemas/nearby.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";

/**
 * `#/nearby` (CH-14, P1): pharmacies near her home that may have her medicines. Her home pincode (typed, or said
 * and read back before it is saved), her prescription with its source label, then the places that have every
 * item (nearest first) and those with the most, each with real prices and sources, "demo stock", Call, Directions
 * and Send ahead. The best match is said in her language through fixed phrases; names stay as written.
 */

/** How long the mic stays open for the pincode. */
const LISTEN_MS = 9000;
/** Cards shown per list before "Show more". */
const FIRST = 3;
/** The best match was said once on opening: per tab, profile, prescription and language. */
const SAID_KEY = "dictora:p1.said";

const svg = (node: IconNode): SVGElement => {
  const el = createElement(node);
  el.classList.add("icon");
  el.setAttribute("aria-hidden", "true");
  return el;
};

const inr = (n: number) => n.toFixed(2);
const km = (n: number) => n.toFixed(1);
const ios = () =>
  /iP(?:hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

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
  const items = new Map(data.items.map((i) => [i.id, i]));
  const reload = () => render(ctx);

  /** "Oct 2026" for a month, "25 Mar 2026" for a day, in her language. */
  const when = (date: string): string => {
    const m = /^(\d{4})-(\d{2})$/.exec(date);
    if (!m) return labelDate(date, lang);
    try {
      return new Intl.DateTimeFormat(lang, { month: "short", year: "numeric", timeZone: "UTC" }).format(
        new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)),
      );
    } catch {
      return date;
    }
  };

  /** Where a price comes from, as a link: "NPPA Pharma Sahi Daam (IPDMS) brand MRP · Oct 2026". */
  const priceSource = (p: PriceRef) =>
    h(
      "a",
      { class: "small faint", href: p.sourceUrl, target: "_blank", rel: "noopener" },
      `${p.source} · ${when(p.sourceDate ?? p.asOf)}`,
    );

  const priceLine = (p: PriceRef, item: NearbyItem) => {
    const kind =
      p.type === "brand_mrp"
        ? p1("price.brand", { brand: p.brand ?? "" })
        : p.type === "jan_aushadhi_mrp"
          ? p1("price.ja")
          : [
              p1("price.typical", { brand: p.brand ?? "" }),
              item.brand ? p1("price.notBrand", { brand: item.brand }) : "",
            ]
              .filter(Boolean)
              .join(" · ");
    return h(
      "div",
      { class: "small" },
      h("span", { class: "num" }, p1("price.pack", { mrp: inr(p.mrpInr), units: p.packUnits })),
      ` · ${kind}`,
      p.forStrength ? ` · ${p1("price.for", { strength: p.forStrength })}` : "",
      h("br", {}),
      priceSource(p),
    );
  };

  // --- Home pincode: typed, or said and read back (CH-14.R1.2)
  const homeCard = (home: Home) => {
    const input = h("input", {
      id: "p1-pincode",
      name: "pincode",
      inputmode: "numeric",
      autocomplete: "postal-code",
      maxlength: 12,
      value: home.pincode ?? "",
      "aria-describedby": "p1-home-status",
    });
    const save = h("button", { class: "btn primary", type: "submit" }, icon("check"), p1("home.save"));
    const mic = h("button", { class: "btn", type: "button", "aria-describedby": "p1-home-status" });
    const status = h("p", { class: "mic-label me-status", id: "p1-home-status", role: "status" });
    const error = h("p", { class: "error-text", role: "alert" });
    let listening: AbortController | null = null;
    // Cloud speech failed once (limit, outage): the browser's recognition from then on (BUG-033).
    let cloudDown = false;
    const ear = (): "cloud" | "browser" | "none" =>
      ctx.cfg.sttProvider === "cloud" && !cloudDown
        ? "cloud"
        : speechRecognitionAvailable()
          ? "browser"
          : "none";

    type Phase = "idle" | "listening" | "processing" | "heard" | "unclear" | "nomic";
    const show = (phase: Phase, text = "") => {
      mic.dataset["state"] = phase;
      mic.disabled = phase === "processing" || phase === "nomic";
      replace(
        mic,
        phase === "listening" ? icon("stop") : icon(phase === "nomic" ? "micOff" : "mic"),
        phase === "listening" ? t("me.home.stop") : p1("home.say"),
      );
      replace(status, text);
    };
    show(ear() === "none" ? "nomic" : "idle", ear() === "none" ? p1("home.noMic") : "");

    const put = async (pincode: string, method: "voice" | "typed") => {
      save.disabled = true;
      try {
        await ctx.api<Home>("PUT", `/me/patients/${pid}/home`, { pincode, method });
        toast(p1("home.saved"));
        await reload();
      } catch (err) {
        error.textContent = errorText(err, t);
      } finally {
        save.disabled = false;
      }
    };

    const listen = async (): Promise<void> => {
      const how = ear();
      if (how === "none") return show("nomic", p1("home.noMic"));
      stopSpeaking(); // never speak while the mic is open
      const ctl = new AbortController();
      listening = ctl;
      error.textContent = "";
      show("listening", p1("home.listening"));
      let heard: string | null = null;
      let english: string | null = null;
      let micFailed = false;
      if (how === "cloud") {
        let serviceFailed = false;
        const r = await listenOnceCloud(lang, LISTEN_MS, {
          mode: "conversation",
          signal: ctl.signal,
          onStatus: () => show("processing", t("me.yesno.processing")),
          onError: () => (serviceFailed = true),
          onMicError: () => (micFailed = true),
        });
        heard = r?.text ?? null;
        english = r?.english ?? null;
        if (serviceFailed && !ctl.signal.aborted) {
          cloudDown = true;
          listening = null;
          return listen();
        }
      } else {
        heard = await listenOnce(
          lang,
          LISTEN_MS,
          (interim) => replace(status, interim),
          ctl.signal,
          () => {
            micFailed = true;
          },
        );
      }
      if (ctl.signal.aborted) return;
      listening = null;
      if (micFailed) return show("nomic", p1("home.noMic"));
      const said = heard?.trim() ?? "";
      const pin = (said && pincodeFromSpeech(said)) || (english ? pincodeFromSpeech(english) : null);
      const heardLine = said ? t("me.yesno.heard", { text: said }) : "";
      if (!pin) return show("unclear", [heardLine, p1("home.unclear")].filter(Boolean).join(" "));
      show("heard", heardLine);
      input.value = pin;
      // Read back digit by digit; saved only on her yes (by voice or tap).
      const yes = await ctx.askYesNo(p1("home.confirm", { digits: spokenDigits(pin) }), {
        title: p1("home.title"),
      });
      if (yes.answer === "yes") await put(pin, "voice");
      else show("idle", p1("home.notSaved"));
    };

    mic.addEventListener("click", () => {
      if (listening) {
        listening.abort(); // a second tap stops listening
        listening = null;
        show("idle");
        return;
      }
      void listen();
    });

    const form = h(
      "form",
      { class: "stack", novalidate: true },
      h("h2", {}, icon("house"), " ", p1("home.title")),
      home.pincode && home.area ? h("p", { class: "muted" }, `${home.pincode} · ${home.area}`) : null,
      h("label", { class: "field", for: "p1-pincode" }, p1("home.label"), input),
      h("div", { class: "row" }, save, mic),
      status,
      error,
      h("p", { class: "small muted" }, p1("home.private")),
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const pin = typedPincode(input.value);
      if (!pin) {
        error.textContent = p1("home.bad");
        input.focus();
        return;
      }
      error.textContent = "";
      void put(pin, "typed");
    });
    return h("section", { class: "card" }, form);
  };

  // --- Her prescription, with its source label (C19)
  const rxCard = () => {
    if (!data.visit) return null;
    const pick =
      data.visits.length > 1
        ? h(
            "label",
            { class: "field" },
            p1("rx.pick"),
            h(
              "select",
              {
                name: "visit",
                onchange: (e: Event) => ctx.go("nearby", { visit: (e.target as HTMLSelectElement).value }),
              },
              data.visits.map((v) =>
                h(
                  "option",
                  { value: v.id, selected: v.id === data.visit!.id },
                  [labelDate(v.date, lang), v.doctor, p1("rx.count", { n: v.rxCount })]
                    .filter(Boolean)
                    .join(" · "),
                ),
              ),
            ),
          )
        : null;
    return h(
      "section",
      { class: "card stack", "aria-labelledby": "p1-rx" },
      h("h2", { id: "p1-rx" }, icon("pill"), " ", p1("rx.title")),
      pick,
      h("p", { class: "small muted" }, data.visit.label.text),
      h(
        "ul",
        { class: "me-lines" },
        data.items.map((i) =>
          h(
            "li",
            { "data-item": i.id },
            h("strong", {}, i.name),
            h("p", { class: "small muted" }, i.asPrescribed),
            i.ceiling
              ? h(
                  "p",
                  { class: "small" },
                  p1("rx.cap", { price: inr(i.ceiling.perUnitInr) }),
                  " · ",
                  priceSource(i.ceiling),
                )
              : null,
          ),
        ),
      ),
    );
  };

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

  // --- Send ahead: the share sheet, else WhatsApp, SMS or Copy (CH-14.R5.3). Nothing is sent by itself.
  const sendAhead = async (place: NearbyPharmacy, panel: HTMLElement) => {
    if (!data.prescription) return;
    const text = sendAheadText({
      ...data.prescription,
      lines: data.items.map((i) => i.asPrescribed),
      pharmacy: place.name,
    });
    const title = p1("send.title", { name: data.prescription.patientName });
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return; // she closed the sheet
      }
    }
    const preview = h("textarea", { class: "message-preview", readonly: true, rows: 9 }, text);
    const box = h("details", {}, h("summary", {}, p1("send.preview")), preview);
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast(p1("send.copied"));
      } catch {
        box.open = true;
        preview.focus();
        preview.select();
        toast(p1("send.manual"), { tone: "warn" });
      }
    };
    replace(
      panel,
      h("p", { class: "small muted" }, p1("send.note")),
      h(
        "div",
        { class: "row" },
        h(
          "a",
          { class: "btn", href: whatsappLink(text), target: "_blank", rel: "noopener" },
          icon("message"),
          p1("send.whatsapp"),
        ),
        h("a", { class: "btn", href: smsLink(text, ios()) }, icon("send"), p1("send.sms")),
        h("button", { class: "btn", type: "button", onclick: () => void copy() }, svg(Copy), p1("send.copy")),
      ),
      box,
    );
  };

  // --- One place
  const itemRow = (place: NearbyPharmacy, it: PharmacyItem) => {
    const item = items.get(it.itemId);
    if (!item) return null;
    if (it.ok)
      return h(
        "li",
        { "data-item": it.itemId },
        icon("check"),
        " ",
        h("strong", {}, item.name),
        it.price ? priceLine(it.price, item) : h("p", { class: "small muted" }, p1("price.none")),
      );
    const missing = place.missing.find((m) => m.itemId === it.itemId);
    return h(
      "li",
      { "data-item": it.itemId },
      icon("x"),
      " ",
      h("strong", {}, item.name),
      h("p", { class: "small" }, p1(`reason.${it.reason ?? "stock"}`)),
      h(
        "p",
        { class: "small muted" },
        missing?.nearest
          ? p1("missing.nearest", { name: missing.nearest.name, km: km(missing.nearest.distanceKm) })
          : p1("missing.none"),
      ),
    );
  };

  const placeCard = (place: NearbyPharmacy) => {
    const panel = h("div", { class: "stack" });
    return h(
      "article",
      { class: "card stack", "data-id": place.id },
      h(
        "div",
        { class: "row between" },
        h("h3", {}, place.name),
        h("span", { class: "num" }, p1("km", { km: km(place.distanceKm) })),
      ),
      h(
        "div",
        { class: "chips" },
        h("span", { class: "chip info" }, p1(`kind.${place.kind}`)),
        h("span", { class: "chip warn" }, data.labels.stock),
        place.demo ? h("span", { class: "chip" }, p1("place.demo")) : null,
        h(
          "span",
          { class: place.complete ? "chip done" : "chip" },
          p1("has", { has: place.has, of: place.of }),
        ),
      ),
      place.address ? h("p", { class: "small muted" }, place.address) : null,
      place.openingHours
        ? h("p", { class: "small muted" }, p1("hours", { hours: place.openingHours }))
        : null,
      h(
        "ul",
        { class: "me-lines" },
        place.items.map((it) => itemRow(place, it)),
      ),
      place.totalInr !== null
        ? h("p", {}, h("strong", { class: "num" }, p1("total", { total: inr(place.totalInr) })))
        : null,
      place.unpriced ? h("p", { class: "small muted" }, p1("unpriced", { n: place.unpriced })) : null,
      h(
        "div",
        { class: "row" },
        place.phones.map((ph) =>
          h(
            "a",
            { class: "btn", href: ph.tel },
            svg(Phone),
            p1("call"),
            " ",
            h("span", { class: "num" }, ph.display),
          ),
        ),
        h(
          "a",
          { class: "btn", href: place.directionsUrl, target: "_blank", rel: "noopener" },
          svg(Navigation),
          p1("directions"),
        ),
        data.prescription
          ? h(
              "button",
              { class: "btn primary", type: "button", onclick: () => void sendAhead(place, panel) },
              icon("share"),
              p1("send"),
            )
          : null,
      ),
      panel,
      h(
        "p",
        { class: "small faint" },
        place.sourceRef
          ? h(
              "a",
              { href: place.sourceRef, target: "_blank", rel: "noopener" },
              p1("source", { source: place.source }),
            )
          : p1("source", { source: place.source }),
      ),
    );
  };

  /** A list: the first few cards, the rest behind "Show more". */
  const list = (id: string, title: string, places: NearbyPharmacy[], empty: string | null) =>
    h(
      "section",
      { class: "stack", "aria-labelledby": id },
      h("h2", { id }, title),
      places.length
        ? places.slice(0, FIRST).map(placeCard)
        : empty
          ? h("p", { class: "card empty" }, empty)
          : null,
      places.length > FIRST
        ? h(
            "details",
            { class: "stack" },
            h("summary", { class: "btn ghost" }, p1("list.more", { n: places.length - FIRST })),
            places.slice(FIRST).map(placeCard),
          )
        : null,
    );

  // --- The best match, said in her language through fixed phrases (CH-14.R7.1)
  const top = data.pharmacies[0];
  const bestMatch = (): string =>
    !top
      ? p1("say.none")
      : top.complete
        ? p1("say.all", { name: top.name, km: km(top.distanceKm), n: top.of })
        : p1("say.some", { name: top.name, km: km(top.distanceKm), has: top.has, n: top.of });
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
    homeCard(data.home),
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
