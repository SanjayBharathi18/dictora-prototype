import { h, icon, replace } from "../../lib/dom.ts";
import { LANGUAGES } from "../../../shared/i18n/languages.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type { Profile } from "../../../shared/schemas/platform.ts";
import type { StartCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { relationText } from "../relations.ts";

/**
 * `#/profiles`: whose record to open, one row each: her own, or one shared with this number as
 * family. With none of her own, she can make one with this number (open at once when there is nothing else).
 */
export async function renderProfiles(ctx: StartCtx): Promise<void> {
  const { t } = ctx;
  const profiles = ctx.session?.profiles ?? [];
  const hasSelf = profiles.some((p) => p.role === "self");

  const pick = (p: Profile) => {
    const chev = icon("chevron");
    chev.classList.add("chev");
    const about = [
      p.role === "self"
        ? t("me.profiles.self")
        : t("me.profiles.shared", { relation: relationText(p.relation, t) }),
      p.ageYears != null ? t("me.profiles.years", { n: p.ageYears }) : null,
    ].filter(Boolean);
    return h(
      "button",
      { class: "rowlink me-profile", type: "button", onclick: () => ctx.choose(p.patientId) },
      h("span", { class: "ri" }, icon(p.role === "self" ? "house" : "family")),
      h("span", { class: "rt" }, h("strong", {}, p.name), h("small", {}, about.join(", "))),
      chev,
    );
  };

  const createForm = () => {
    const name = h("input", {
      id: "me-new-name",
      name: "name",
      autocomplete: "name",
      maxlength: 120,
      required: true,
    });
    const age = h("input", {
      id: "me-new-age",
      name: "age",
      type: "number",
      inputmode: "numeric",
      min: 0,
      max: 130,
    });
    const sex = h(
      "select",
      { id: "me-new-sex", name: "sex", class: "me-select" },
      h("option", { value: "" }, ""),
      (["F", "M", "O"] as const).map((s) => h("option", { value: s }, t(`me.sex.${s}`))),
    );
    const language = h(
      "select",
      { id: "me-new-lang", name: "language", class: "me-select" },
      LANGUAGES.map((l) =>
        h("option", { value: l.code, selected: l.code === ctx.lang ? true : null }, l.native),
      ),
    );
    const error = h("p", { class: "me-hint bad", role: "alert" });
    const save = h("button", { class: "btn primary lg block", type: "submit" }, t("me.profiles.save"));
    const field = (id: string, label: string, control: HTMLElement) =>
      h("label", { class: "field", for: id }, label, control);
    const form = h(
      "form",
      { class: "me-form", novalidate: true },
      field("me-new-name", t("me.profiles.name"), name),
      h(
        "div",
        { class: "me-two" },
        field("me-new-age", t("me.profiles.age"), age),
        field("me-new-sex", t("me.profiles.sex"), sex),
      ),
      field("me-new-lang", t("me.profiles.language"), language),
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

  const expand = icon("expand");
  replace(
    ctx.el,
    h("h1", {}, t("me.profiles.title")),
    profiles.length
      ? h("div", { class: "rows me-profiles" }, profiles.map(pick))
      : h("p", { class: "me-lead" }, t("me.profiles.none")),
    hasSelf
      ? null
      : profiles.length
        ? h(
            "details",
            { class: "me-fold me-create" },
            h("summary", {}, icon("plus"), h("span", {}, t("me.profiles.create")), expand),
            h("div", { class: "me-fold-body" }, createForm()),
          )
        : h(
            "section",
            { class: "me-create", "aria-labelledby": "me-create-h" },
            h("div", { class: "sec-h" }, h("h2", { id: "me-create-h" }, t("me.profiles.create"))),
            createForm(),
          ),
  );
}
