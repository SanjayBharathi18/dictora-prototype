import { h, icon, replace, type IconName } from "../../lib/dom.ts";
import { setPref } from "../../lib/prefs.ts";
import { toast } from "../../lib/toast.ts";
import { LANGUAGES } from "../../../shared/i18n/languages.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type { ViewCtx } from "../ctx.ts";
import { largeTextOn, profileKeyOf, setLargeText } from "../app.ts";
import { errorText } from "../errors.ts";
import { langMenu } from "../lang-menu.ts";

/** A row with a language menu at its end (lang-menu.ts): the row's words name the menu for screen readers. */
function langRow(ic: IconName, label: string, menu: HTMLElement): HTMLElement {
  return h(
    "div",
    { class: "rowlink me-set" },
    h("span", { class: "ri" }, icon(ic)),
    h("span", { class: "rt" }, label),
    menu,
  );
}

/**
 * `#/settings`, opened from More: Large text, the language of the app for this account (or the
 * profile's), and the profile's own language (what she hears; family may set it for her), each language in the
 * language menu. Then who is signed in, and signing out, which also forgets the profile she had open,
 * so the next sign-in on an account with more than one profile asks whose record.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, patient, session } = ctx;
  const pid = encodeURIComponent(patient.patientId);
  const own = session.account.uiLanguage;
  const failed = (err: unknown) => toast(errorText(err, t), { tone: "danger" });
  const saved = async () => {
    toast(t("me.saved"));
    await ctx.refresh();
  };
  const languages = LANGUAGES.map((l) => ({ value: l.code, label: l.native }));

  const large = h("input", {
    type: "checkbox",
    class: "switch",
    role: "switch",
    id: "me-large",
    checked: largeTextOn() ? true : null,
  });
  large.addEventListener("change", () => setLargeText(large.checked));

  const appLang = langMenu({
    id: "me-app-lang",
    label: t("me.settings.appLanguage"),
    value: own ?? "",
    options: [{ value: "", label: t("me.settings.sameAsProfile") }, ...languages],
    onPick: (v) => {
      const uiLanguage = (v || null) as LangCode | null;
      ctx
        .api("PATCH", "/me", { uiLanguage })
        .then(() => {
          if (uiLanguage) setPref("me.lang", uiLanguage);
          return saved();
        })
        .catch(failed);
    },
  });

  const profileLabel = t("me.settings.profileLanguage", { name: patient.firstName });
  const herLang = langMenu({
    id: "me-profile-lang",
    label: profileLabel,
    value: patient.language,
    options: languages,
    onPick: (v) => {
      ctx.api("PATCH", `/me/patients/${pid}`, { preferredLanguage: v }).then(saved).catch(failed);
    },
  });

  replace(
    ctx.el,
    h("h1", {}, t("me.tile.settings")),
    h(
      "div",
      { class: "rows me-settings" },
      h(
        "div",
        { class: "rowlink me-set" },
        h("span", { class: "ri" }, icon("text")),
        h("label", { class: "rt", for: "me-large" }, t("me.settings.largeText")),
        large,
      ),
      langRow("languages", t("me.settings.appLanguage"), appLang),
      langRow("volume", profileLabel, herLang),
    ),
    h(
      "p",
      { class: "me-note me-signed" },
      t("me.settings.signedInAs", { phone: session.account.phoneMasked }),
    ),
    h(
      "div",
      { class: "rows" },
      h(
        "button",
        {
          class: "rowlink danger",
          type: "button",
          onclick: () =>
            void ctx
              .api("POST", "/auth/logout", {})
              .then(() => {
                setPref(profileKeyOf(session.account.id), "");
                return ctx.refresh();
              })
              .catch(failed),
        },
        h("span", { class: "ri" }, icon("logOut")),
        h("span", { class: "rt" }, t("me.signOut")),
      ),
    ),
  );
}
