import { ApiErr } from "../../lib/api.ts";
import { logoMark } from "../../lib/brand.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { setRole } from "../../lib/role.ts";
import { reducedMotion } from "../../lib/ui.ts";
import { normalizePhone } from "../../../shared/patient/phone.ts";
import type { Me } from "../../../shared/schemas/platform.ts";
import type { StartCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";

const BRAND = "Dictora";
/** The demo numbers (`shared/demo/meenakshi.ts`): Meenakshi and her son Karthik. */
const DEMO_PHONES = [
  { phone: "9000000021", key: "me.signin.demoMeenakshi" },
  { phone: "9000000022", key: "me.signin.demoKarthik" },
];
const CODE_LENGTH = 6;
/** Six digits in: a breath, so the last one is seen, before the code is checked. */
const CHECK_MS = 180;
/** The closed boxes and their tick stay this long before home comes in. */
const DONE_MS = 700;
/** A wrong code stays red this long, then the boxes empty for another try. */
const BAD_MS = 900;

type OtpReply = { ok: true; expiresInSec: number; demoCode: string };

/** "9000000022" → "90000 00022": a mobile number read in two halves. */
const grouped = (digits: string) => (digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits);
/** "482913" → "482 913". */
const codeText = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** Her typing, as the digits of one mobile number: a +91 or 0 in front is dropped. */
function phoneDigits(typed: string): string {
  let d = typed.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  if (d.length > 10 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
}

function shake(el: HTMLElement): void {
  el.classList.remove("shake");
  void el.offsetWidth; // start the animation again
  el.classList.add("shake");
}

/**
 * `#/signin`: the logo, her mobile number in one field that groups it as she
 * types and ticks it once it is a real number, then the 6-digit code in six boxes (one field underneath, so a
 * pasted or auto-filled code works) that checks itself at the sixth digit and closes into one shape. There is no
 * SMS service: in demo mode the code comes back from the server and a chip labelled "Demo code" fills it in;
 * the demo numbers are chips too.
 */
export async function renderSignin(ctx: StartCtx): Promise<void> {
  const { t } = ctx;
  const body = h("div", { class: "me-signin-body" });

  /** A step comes in from its side: the code from the right, the number back from the left. */
  const slide = (dir: 1 | -1) => {
    if (reducedMotion()) return;
    const ease =
      getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim() || "ease-out";
    body.animate(
      [
        { opacity: 0, transform: `translateX(${dir * 28}px)` },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: 300,
        easing: ease,
      },
    );
  };

  const phoneStep = (digits = "") => {
    let touched = false;
    let busy = false;
    const input = h("input", {
      id: "me-phone",
      name: "phone",
      type: "tel",
      inputmode: "numeric",
      autocomplete: "tel-national",
      maxlength: 24,
      value: grouped(digits),
      "aria-describedby": "me-phone-hint",
      "data-autofocus": true,
    });
    const tick = h("span", { class: "me-tick-slot" });
    const box = h(
      "div",
      { class: "box" },
      h("span", { class: "pre", "aria-hidden": "true" }, "+91"),
      input,
      tick,
    );
    const hint = h("p", { class: "me-hint", id: "me-phone-hint", "aria-live": "polite" });
    const label = () => t("me.signin.getCode");
    const get = h(
      "button",
      {
        class: "btn primary lg block",
        type: "submit",
        "aria-disabled": "true",
        "aria-describedby": "me-why",
      },
      label(),
    );
    const why = h("p", { class: "me-hint", id: "me-why" });

    const update = (fromBlur = false) => {
      const d = phoneDigits(input.value);
      // Grouped as she types at the end; editing in the middle keeps the caret where it is.
      if (document.activeElement !== input || input.selectionStart === input.value.length)
        input.value = grouped(d);
      const ok = normalizePhone(d) !== null;
      if (fromBlur && d.length && !ok) touched = true;
      if (ok) touched = false;
      const bad = touched && !ok && d.length > 0;
      box.classList.toggle("bad", bad);
      hint.classList.toggle("bad", bad);
      if (bad) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
      const left = 10 - d.length;
      hint.textContent = bad
        ? d.length === 10
          ? t("me.signin.badStart")
          : t("me.signin.badDigits", { n: d.length })
        : !ok && d.length && left > 0
          ? left === 1
            ? t("me.signin.moreDigit")
            : t("me.signin.moreDigits", { n: left })
          : "";
      if (ok && !tick.firstChild) tick.append(h("span", { class: "tick" }, icon("check")));
      if (!ok) tick.replaceChildren();
      if (!busy) get.setAttribute("aria-disabled", String(!ok));
      why.textContent = ok ? "" : t("me.signin.needNumber");
    };

    const fail = (text: string) => {
      busy = false;
      replace(get, label());
      get.removeAttribute("aria-busy");
      update();
      box.classList.add("bad");
      hint.classList.add("bad");
      hint.textContent = text;
      shake(box);
      input.focus();
    };

    const ask = (phone: string) => {
      if (busy) return; // a code is on its way
      busy = true;
      get.setAttribute("aria-disabled", "true");
      get.setAttribute("aria-busy", "true");
      replace(get, icon("loader"), h("span", { class: "visually-hidden" }, label()));
      get.querySelector(".icon")?.classList.add("spin");
      ctx
        .api<OtpReply>("POST", "/auth/otp", { phone })
        .then((r) => {
          replace(get, icon("check"), h("span", { class: "visually-hidden" }, label()));
          window.setTimeout(
            () => {
              codeStep(phone, r.demoCode);
              slide(1);
            },
            reducedMotion() ? 0 : 380,
          );
        })
        .catch((err: unknown) =>
          fail(
            err instanceof ApiErr && err.code === "invalid_body"
              ? t("me.signin.badPhone")
              : errorText(err, t),
          ),
        );
    };

    input.addEventListener("input", () => update());
    input.addEventListener("blur", () => update(true));
    const form = h(
      "form",
      { novalidate: true },
      h("div", { class: "field" }, h("label", { for: "me-phone" }, t("me.signin.phone")), box, hint),
      ctx.cfg.demo
        ? h(
            "div",
            { class: "demo-chips" },
            DEMO_PHONES.map((d) =>
              h(
                "button",
                {
                  type: "button",
                  onclick: () => {
                    input.value = grouped(d.phone);
                    update();
                    get.focus();
                  },
                },
                t(d.key, { phone: grouped(d.phone) }),
              ),
            ),
          )
        : null,
      h("div", { class: "me-get" }, get, why),
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const phone = normalizePhone(input.value);
      if (phone) return ask(phone);
      touched = true;
      update();
      shake(box);
      input.focus();
    });
    replace(body, form);
    update();
    input.focus({ preventScroll: true });
  };

  const codeStep = (phone: string, demoCode: string) => {
    let busy = false;
    const input = h("input", {
      id: "me-code",
      name: "code",
      inputmode: "numeric",
      autocomplete: "one-time-code",
      pattern: "[0-9]*",
      maxlength: CODE_LENGTH,
      "aria-describedby": demoCode ? "me-code-hint me-code-note" : "me-code-hint",
      "data-autofocus": true,
    });
    const boxes = Array.from({ length: CODE_LENGTH }, () => h("span", {}));
    const otp = h("div", { class: "otp" }, boxes, input);
    const hint = h("p", { class: "otp-hint", id: "me-code-hint", "aria-live": "polite" });

    const paint = () => {
      const v = input.value;
      const focused = document.activeElement === input;
      boxes.forEach((b, i) => {
        const ch = v[i] ?? "";
        if ((b.textContent ?? "") !== ch) b.replaceChildren(...(ch ? [h("b", {}, ch)] : []));
        b.classList.toggle("cur", focused && i === Math.min(v.length, CODE_LENGTH - 1));
      });
    };

    const fail = (text: string) => {
      otp.classList.add("bad");
      shake(otp);
      hint.textContent = text;
      hint.classList.add("bad");
      input.setAttribute("aria-invalid", "true");
      navigator.vibrate?.([12, 40, 12]);
      window.setTimeout(() => {
        otp.classList.remove("bad");
        input.value = "";
        paint();
        input.focus();
      }, BAD_MS);
    };

    const verify = (code: string) => {
      if (busy || otp.classList.contains("done")) return;
      if (code.length !== CODE_LENGTH) return fail(t("me.signin.codeShort"));
      busy = true;
      ctx
        .api<Me>("POST", "/auth/verify", { phone, code })
        .then((me) => {
          hint.textContent = "";
          input.blur();
          otp.classList.add("done");
          otp.append(h("i", { class: "done-tick", "aria-hidden": "true" }, icon("check")));
          navigator.vibrate?.(8);
          window.setTimeout(
            () => ctx.signedIn({ account: me.account, profiles: me.profiles }),
            reducedMotion() ? 0 : DONE_MS,
          );
        })
        .catch((err: unknown) => {
          busy = false;
          fail(errorText(err, t));
        });
    };

    input.addEventListener("input", () => {
      const digits = input.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
      if (digits !== input.value) input.value = digits;
      hint.textContent = "";
      hint.classList.remove("bad");
      input.removeAttribute("aria-invalid");
      paint();
      if (digits.length === CODE_LENGTH) window.setTimeout(() => verify(digits), CHECK_MS);
    });
    input.addEventListener("focus", paint);
    input.addEventListener("blur", paint);
    const form = h(
      "form",
      { novalidate: true },
      h("label", { for: "me-code", class: "visually-hidden" }, t("me.signin.code")),
      otp,
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      verify(input.value);
    });

    replace(
      body,
      demoCode
        ? h("p", { class: "me-sent" }, h("strong", { class: "mono" }, `+91 ${grouped(phone)}`))
        : h("p", { class: "me-sent" }, t("me.signin.codeSent", { phone: grouped(phone) })),
      demoCode ? h("p", { class: "me-hint", id: "me-code-note" }, t("me.signin.demoCodeNote")) : null,
      form,
      hint,
      demoCode
        ? h(
            "div",
            { class: "demo-chips" },
            h(
              "button",
              {
                id: "me-demo-code",
                type: "button",
                onclick: () => {
                  input.value = demoCode;
                  input.dispatchEvent(new Event("input"));
                },
              },
              t("me.signin.demoCode"),
              " ",
              h("span", { class: "mono" }, codeText(demoCode)),
            ),
          )
        : null,
      h(
        "button",
        {
          class: "btn ghost me-change",
          type: "button",
          onclick: () => {
            phoneStep(phone);
            slide(-1);
          },
        },
        icon("left"),
        t("me.signin.otherNumber"),
      ),
    );
    paint();
    input.focus({ preventScroll: true });
  };

  replace(
    ctx.el,
    h(
      "div",
      { class: "me-signin" },
      h("span", { class: "logo" }, logoMark(), BRAND),
      h("h1", {}, t("me.signin.title")),
      body,
      h(
        "p",
        { class: "me-signin-foot" },
        h(
          "a",
          {
            class: "btn ghost sm",
            href: "/",
            onclick: () => setRole(null), // back to the start page, with no cover
          },
          icon("users"),
          t("me.switchRole"),
        ),
      ),
    ),
  );
  phoneStep();
}
