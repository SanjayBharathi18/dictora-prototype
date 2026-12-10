import { h, icon, replace } from "../../lib/dom.ts";
import { LANGUAGES } from "../../../shared/i18n/languages.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type { Profile } from "../../../shared/schemas/platform.ts";
import type { StartCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { relationText } from "../relations.ts";

/**
 * `#/profiles` (CH-09.R2.5, R3): whose record to open: her own, or one shared with this number as
 * family. With none of her own, she can make one with this number.
 */
export async function renderProfiles(ctx: StartCtx): Promise<void> {
  const { t } = ctx;
  const profiles = ctx.session?.profiles ?? [];
  const hasSelf = profiles.some((p) => p.role === "self");

  const pick = (p: Profile) =>
    h(
      "button",
      { class: "btn xl me-profile", type: "button", onclick: () => ctx.choose(p.patientId) },
      icon(p.role === "self" ? "house" : "users"),
      h(
        "span",
        { class: "stack" },
        h("strong", {}, p.name),
        h(
          "span",
          { class: "small muted" },
          [
            p.role === "self"
              ? t("me.profiles.self")
              : t("me.profiles.shared", { relation: relationText(p.relation, t) }),
            p.ageYears != null ? t("me.profiles.years", { n: p.ageYears }) : null,
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      ),
    );

  const createForm = () => {
    const name = h("input", { name: "name", autocomplete: "name", maxlength: 120, required: true });
    const age = h("input", { name: "age", type: "number", inputmode: "numeric", min: 0, max: 130 });
    const sex = h(
      "select",
      { name: "sex" },
      h("option", { value: "" }, "—"),
      (["F", "M", "O"] as const).map((s) => h("option", { value: s }, t(`me.sex.${s}`))),
    );
    const language = h(
      "select",
      { name: "language" },
      LANGUAGES.map((l) =>
        h("option", { value: l.code, selected: l.code === ctx.lang ? true : null }, l.native),
      ),
    );
    const error = h("p", { class: "error-text", role: "alert" });
    const save = h("button", { class: "btn primary xl", type: "submit" }, t("me.profiles.save"));
    const form = h(
      "form",
      { class: "stack", novalidate: true },
      h("label", { class: "field" }, t("me.profiles.name"), name),
      h(
        "div",
        { class: "form-grid" },
        h("label", { class: "field" }, t("me.profiles.age"), age),
        h("label", { class: "field" }, t("me.profiles.sex"), sex),
      ),
      h("label", { class: "field" }, t("me.profiles.language"), language),
      error,
      save,
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!name.value.trim()) {
        name.focus();
        return;
      }
      const years = age.value.trim() === "" ? null : Math.round(Number(age.value));
      save.disabled = true;
      ctx
        .api<Profile>("POST", "/me/patients", {
          name: name.value.trim(),
          ageYears: years != null && Number.isFinite(years) ? years : null,
          sex: sex.value || null,
          preferredLanguage: language.value as LangCode,
        })
        .then((p) => ctx.choose(p.patientId))
        .catch((err: unknown) => {
          error.textContent = errorText(err, t);
          save.disabled = false;
        });
    });
    return form;
  };

  replace(
    ctx.el,
    h("h1", {}, t("me.profiles.title")),
    profiles.length
      ? h("div", { class: "stack" }, profiles.map(pick))
      : h("p", { class: "muted" }, t("me.profiles.none")),
    hasSelf
      ? null
      : profiles.length
        ? h(
            "details",
            { class: "card" },
            h("summary", {}, t("me.profiles.create")),
            h("div", { class: "stack" }, createForm()),
          )
        : h("section", { class: "card stack" }, h("h2", {}, t("me.profiles.create")), createForm()),
  );
}
