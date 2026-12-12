import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { setPref } from "../../lib/prefs.ts";
import { LANGUAGES } from "../../../shared/i18n/languages.ts";
import type { LangCode } from "../../../shared/schemas/api.ts";
import type { ViewCtx } from "../ctx.ts";

/**
 * `#/settings` (CH-09.R3.4): the language of the app for this account (or the profile's), the
 * profile's own language (what she hears; family may set it for her), and signing out.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, patient, session } = ctx;
  const pid = encodeURIComponent(patient.patientId);
  const own = session.account.uiLanguage;

  const appLang = h(
    "select",
    { id: "me-app-lang", name: "appLanguage" },
    h("option", { value: "", selected: own === null ? true : null }, t("me.settings.sameAsProfile")),
    LANGUAGES.map((l) => h("option", { value: l.code, selected: l.code === own ? true : null }, l.native)),
  );
  appLang.addEventListener("change", async () => {
    const uiLanguage = (appLang.value || null) as LangCode | null;
    await ctx.api("PATCH", "/me", { uiLanguage });
    if (uiLanguage) setPref("me.lang", uiLanguage);
    toast(t("me.saved"));
    await ctx.refresh();
  });

  const herLang = h(
    "select",
    { id: "me-profile-lang", name: "profileLanguage" },
    LANGUAGES.map((l) =>
      h("option", { value: l.code, selected: l.code === patient.language ? true : null }, l.native),
    ),
  );
  herLang.addEventListener("change", async () => {
    await ctx.api("PATCH", `/me/patients/${pid}`, { preferredLanguage: herLang.value });
    toast(t("me.saved"));
    await ctx.refresh();
  });

  replace(
    ctx.el,
    h("h1", {}, icon("settings"), " ", t("me.tile.settings")),
    h(
      "section",
      { class: "card stack" },
      h("label", { class: "field" }, t("me.settings.appLanguage"), appLang),
      h("label", { class: "field" }, t("me.settings.profileLanguage", { name: patient.firstName }), herLang),
    ),
    h(
      "section",
      { class: "card stack" },
      h("p", {}, t("me.settings.signedInAs", { phone: session.account.phoneMasked })),
      h(
        "button",
        { class: "btn lg", type: "button", onclick: () => ctx.go("profiles") },
        icon("users"),
        t("me.switchProfile"),
      ),
      h(
        "button",
        {
          class: "btn danger lg",
          type: "button",
          onclick: async () => {
            await ctx.api("POST", "/auth/logout", {});
            await ctx.refresh();
          },
        },
        icon("logOut"),
        t("me.signOut"),
      ),
    ),
  );
}
