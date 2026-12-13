import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { listenOnce, speechRecognitionAvailable } from "../../voice/webspeech.ts";
import { listenOnceCloud } from "../../voice/cloud.ts";
import { stopSpeaking } from "../../voice/speak.ts";
import { pincodeFromSpeech, spokenDigits, typedPincode } from "../../../shared/nearby/pincode.ts";
import type { Home } from "../../../shared/schemas/nearby.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { contextRow, openSheet } from "./nearby-cards.ts";

/** How long the mic stays open for the pincode. */
const LISTEN_MS = 9000;

/**
 * Her home pincode on `#/nearby`: typed, or said and read back digit by digit, and saved only on
 * her yes. `form()` is the form itself (on the page while there is no pincode); `row()` is the pincode as a row
 * of the context card, which opens the form in a sheet. `reload` draws the view again once it is saved.
 */
export function homePincode(
  ctx: ViewCtx,
  p1: ViewCtx["t"],
  home: Home,
  reload: () => Promise<void>,
  root: HTMLElement,
) {
  const { t, lang } = ctx;
  const pid = encodeURIComponent(ctx.patient.patientId);

  const form = (): HTMLElement => {
    const input = h("input", {
      id: "p1-pincode",
      class: "sv-input nb-pin mono",
      name: "pincode",
      inputmode: "numeric",
      autocomplete: "postal-code",
      maxlength: 12,
      placeholder: "560011",
      value: home.pincode ?? "",
      "aria-describedby": "p1-home-status p1-home-private",
    });
    const save = h("button", { class: "btn primary", type: "submit" }, icon("check"), p1("home.save"));
    const mic = h("button", { class: "btn", type: "button", "aria-describedby": "p1-home-status" });
    const status = h("p", { class: "nb-status", id: "p1-home-status", role: "status" });
    const error = h("p", { class: "nb-error", role: "alert" });
    let listening: AbortController | null = null;
    // Cloud speech failed once (limit, outage): the browser's recognition from then on.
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
        phase === "listening" ? icon("stop", { fill: true }) : icon(phase === "nomic" ? "micOff" : "mic"),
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
      let heard: string | null;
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

    const el = h(
      "form",
      { class: "nb-pinform", novalidate: true },
      h("label", { class: "nb-pinlabel", for: "p1-pincode" }, p1("home.label")),
      h("div", { class: "nb-pinrow" }, input, save),
      mic,
      status,
      error,
      h("p", { class: "nb-fine", id: "p1-home-private" }, icon("lock"), h("span", {}, p1("home.private"))),
    );
    el.addEventListener("submit", (e) => {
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
    return el;
  };

  const row = () =>
    contextRow(
      "house",
      p1("home.title"),
      [home.pincode, home.area].filter(Boolean).join(", ") || p1("home.label"),
      () => openSheet(root, { title: p1("home.title"), close: t("me.close") }, form()),
    );

  return { form, row };
}
