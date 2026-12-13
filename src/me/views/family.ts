import { ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { normalizePhone } from "../../../shared/patient/phone.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type { FamilyMember } from "../../../shared/schemas/platform.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { RELATIONS, relationText } from "../relations.ts";

/** "son" → "Son" as a row's title (the word is written for the middle of a sentence); scripts without case stay. */
const capital = (words: string, lang: string) => words.charAt(0).toLocaleUpperCase(lang) + words.slice(1);

/**
 * `#/family`: who else can open her record, one row each. Only she adds or removes someone.
 * Adding asks her first, aloud in her language, for a yes by voice or tap, and the yes is recorded;
 * removing asks once more in a sheet, because it takes the record away from them.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, patient } = ctx;
  const pid = encodeURIComponent(patient.patientId);
  const { members } = await ctx.api<{ members: FamilyMember[] }>("GET", `/me/patients/${pid}/family`);
  const self = patient.role === "self";

  const remove = async (m: FamilyMember, button: HTMLButtonElement) => {
    const sure = await ctx.askYesNo(t("me.family.removeAsk"), {
      yes: t("me.family.remove"),
      danger: true,
      voice: false,
    });
    if (sure.answer !== "yes") return;
    button.disabled = true;
    try {
      await ctx.api("POST", `/me/patients/${pid}/family/${encodeURIComponent(m.accountId)}/remove`, {});
      toast(t("me.family.removed"));
      await render(ctx);
    } catch (err) {
      button.disabled = false;
      toast(errorText(err, t), { tone: "danger" });
    }
  };

  const member = (m: FamilyMember, i: number) => {
    const who = `me-member-${i}`;
    const button = h(
      "button",
      { class: "btn sm danger", type: "button", "aria-describedby": who },
      t("me.family.remove"),
    );
    button.addEventListener("click", () => void remove(m, button));
    return h(
      "li",
      { class: "rowlink me-member", "data-id": m.accountId },
      h("span", { class: "ri" }, icon("person")),
      h(
        "span",
        { class: "rt" },
        h("strong", { id: who }, capital(relationText(m.relation, t), ctx.lang)),
        h(
          "small",
          {},
          h("span", { class: "num" }, m.phoneMasked),
          ", ",
          t("me.family.since", { date: labelDate(m.since, ctx.lang) }),
        ),
      ),
      self ? button : null,
    );
  };

  const addForm = () => {
    const phone = h("input", {
      id: "me-fam-phone",
      name: "phone",
      type: "tel",
      inputmode: "numeric",
      autocomplete: "off",
      maxlength: 24,
      "aria-describedby": "me-fam-hint",
    });
    const relation = h(
      "select",
      { id: "me-fam-rel", name: "relation", class: "me-select" },
      RELATIONS.map((r) => h("option", { value: r }, t(`me.relation.${r}`))),
    );
    const hint = h("p", { class: "me-hint", id: "me-fam-hint", "aria-live": "polite" });
    const box = h("div", { class: "box" }, h("span", { class: "pre", "aria-hidden": "true" }, "+91"), phone);
    const add = h(
      "button",
      { class: "btn primary lg block", type: "submit" },
      icon("userPlus"),
      t("me.family.add"),
    );
    const bad = (words: string) => {
      hint.textContent = words;
      hint.classList.toggle("bad", words !== "");
      box.classList.toggle("bad", words !== "");
      phone.setAttribute("aria-invalid", words ? "true" : "false");
    };
    phone.addEventListener("input", () => bad(""));
    const form = h(
      "form",
      { class: "me-form me-fam-add", novalidate: true, "aria-label": t("me.family.add") },
      h("div", { class: "field" }, h("label", { for: "me-fam-phone" }, t("me.family.phone")), box, hint),
      h("div", { class: "field" }, h("label", { for: "me-fam-rel" }, t("me.family.relation")), relation),
      add,
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const number = normalizePhone(phone.value);
      if (!number) {
        bad(t("me.signin.badPhone"));
        phone.focus();
        return;
      }
      bad("");
      add.disabled = true;
      void (async () => {
        try {
          // Her yes first, in her language.
          const yes = await ctx.askYesNo(
            t("me.family.ask", { relation: t(`me.relation.${relation.value}`) }),
          );
          if (yes.answer !== "yes") {
            toast(t("me.family.notAdded"));
            return;
          }
          await ctx.api("POST", `/me/patients/${pid}/family`, {
            phone: number,
            relation: relation.value,
            consent: { given: true, method: yes.method, transcript: yes.heard, language: ctx.lang },
          });
          toast(t("me.family.added"));
          await render(ctx);
        } catch (err) {
          bad(
            err instanceof ApiErr && err.code === "invalid_body"
              ? t("me.signin.badPhone")
              : errorText(err, t),
          );
        } finally {
          add.disabled = false;
        }
      })();
    });
    return form;
  };

  replace(
    ctx.el,
    h("h1", {}, t("me.tile.family")),
    h("p", { class: "me-lead" }, t("me.family.intro")),
    members.length
      ? h("ul", { class: "rows me-members" }, members.map(member))
      : h("p", { class: "me-note me-fam-none" }, icon("family"), h("span", {}, t("me.family.none"))),
    self ? addForm() : h("p", { class: "me-note me-self-only" }, t("me.family.selfOnly")),
  );
}
