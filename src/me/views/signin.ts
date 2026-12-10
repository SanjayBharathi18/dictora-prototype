import { ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { normalizePhone } from "../../../shared/patient/phone.ts";
import type { Me } from "../../../shared/schemas/platform.ts";
import type { StartCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";

/** The demo numbers (`shared/demo/meenakshi.ts`): Meenakshi and her son Karthik. */
const DEMO_PHONES = ["9000000021", "9000000022"];

type OtpReply = { ok: true; expiresInSec: number; demoCode: string };

/**
 * `#/signin` (CH-09.R2): her mobile number, then a 6-digit code. There is no SMS service: in demo mode
 * the code comes back from the server and is shown in a box labelled "Demo code" (C9).
 */
export async function renderSignin(ctx: StartCtx): Promise<void> {
  const { t } = ctx;

  const phoneStep = (typed = "") => {
    const input = h("input", {
      id: "me-phone",
      name: "phone",
      type: "tel",
      inputmode: "numeric",
      autocomplete: "tel",
      maxlength: 24,
      required: true,
      value: typed,
    });
    const error = h("p", { class: "error-text", role: "alert" });
    const submit = h("button", { class: "btn primary xl", type: "submit" }, t("me.signin.getCode"));
    const form = h(
      "form",
      { class: "stack", novalidate: true },
      h("label", { class: "field" }, t("me.signin.phone"), input),
      error,
      submit,
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const phone = normalizePhone(input.value);
      if (!phone) {
        error.textContent = t("me.signin.badPhone");
        input.focus();
        return;
      }
      submit.disabled = true;
      error.textContent = "";
      ctx
        .api<OtpReply>("POST", "/auth/otp", { phone })
        .then((r) => codeStep(phone, r.demoCode))
        .catch((err: unknown) => {
          error.textContent =
            err instanceof ApiErr && err.code === "invalid_body"
              ? t("me.signin.badPhone")
              : errorText(err, t);
          submit.disabled = false;
        });
    });
    replace(
      ctx.el,
      h("h1", {}, t("me.signin.title")),
      h("p", { class: "muted" }, t("me.signin.intro")),
      form,
      ctx.cfg.demo
        ? h(
            "div",
            { class: "stack" },
            h("p", { class: "small muted" }, t("me.signin.demoNumbers")),
            h(
              "div",
              { class: "row" },
              DEMO_PHONES.map((p) =>
                h(
                  "button",
                  {
                    class: "btn",
                    type: "button",
                    onclick: () => {
                      input.value = p;
                      submit.focus();
                    },
                  },
                  icon("pencil"),
                  p,
                ),
              ),
            ),
          )
        : null,
    );
    input.focus();
  };

  const codeStep = (phone: string, demoCode: string) => {
    const input = h("input", {
      id: "me-code",
      name: "code",
      inputmode: "numeric",
      autocomplete: "one-time-code",
      maxlength: 6,
      required: true,
      value: demoCode,
    });
    const error = h("p", { class: "error-text", role: "alert" });
    const submit = h("button", { class: "btn primary xl", type: "submit" }, t("me.signin.submit"));
    const form = h(
      "form",
      { class: "stack", novalidate: true },
      h("label", { class: "field" }, t("me.signin.code"), input),
      error,
      submit,
      h(
        "button",
        { class: "btn ghost", type: "button", onclick: () => phoneStep(phone) },
        t("me.signin.otherNumber"),
      ),
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submit.disabled = true;
      error.textContent = "";
      ctx
        .api<Me>("POST", "/auth/verify", { phone, code: input.value.trim() })
        .then((me) => ctx.signedIn({ account: me.account, profiles: me.profiles }))
        .catch((err: unknown) => {
          error.textContent = errorText(err, t);
          submit.disabled = false;
          input.select();
        });
    });
    replace(
      ctx.el,
      h("h1", {}, t("me.signin.title")),
      demoCode
        ? h(
            "section",
            { class: "card stack me-demo-code", "aria-labelledby": "me-demo-code" },
            h("p", { class: "eyebrow", id: "me-demo-code" }, t("me.signin.demoCode")),
            h("p", { class: "me-code num", lang: "en" }, demoCode),
            h("p", { class: "small muted" }, t("me.signin.demoCodeNote")),
          )
        : null,
      form,
    );
    submit.focus();
  };

  phoneStep();
}
