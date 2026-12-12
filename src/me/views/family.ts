import { ApiErr } from "../../lib/api.ts";
import { h, icon, replace } from "../../lib/dom.ts";
import { toast } from "../../lib/toast.ts";
import { normalizePhone } from "../../../shared/patient/phone.ts";
import { labelDate } from "../../../shared/record/provenance.ts";
import type { FamilyMember } from "../../../shared/schemas/platform.ts";
import type { ViewCtx } from "../ctx.ts";
import { errorText } from "../errors.ts";
import { RELATIONS, relationText } from "../relations.ts";

/**
 * `#/family` (CH-09.R3.2, R3.3): who else can open her record. Only she adds or removes someone, and
 * adding asks her first, aloud in her language, for a yes by voice or tap (C4); the yes is recorded.
 */
export async function render(ctx: ViewCtx): Promise<void> {
  const { t, patient } = ctx;
  const pid = encodeURIComponent(patient.patientId);
  const { members } = await ctx.api<{ members: FamilyMember[] }>("GET", `/me/patients/${pid}/family`);
  const self = patient.role === "self";

  const member = (m: FamilyMember) =>
    h(
      "li",
      { class: "row between", "data-id": m.accountId },
      h(
        "span",
        {},
        h("strong", {}, relationText(m.relation, t)),
        " · ",
        h("span", { class: "num" }, m.phoneMasked),
        h(
          "span",
          { class: "small muted" },
          ` · ${t("me.family.since", { date: labelDate(m.since, ctx.lang) })}`,
        ),
      ),
      self
        ? h(
            "button",
            {
              class: "btn danger",
              type: "button",
              onclick: async () => {
                await ctx.api(
                  "POST",
                  `/me/patients/${pid}/family/${encodeURIComponent(m.accountId)}/remove`,
                  {},
                );
                toast(t("me.family.removed"));
                await render(ctx);
              },
            },
            icon("trash"),
            t("me.family.remove"),
          )
        : null,
    );

  const addForm = () => {
    const phone = h("input", {
      name: "phone",
      type: "tel",
      inputmode: "numeric",
      autocomplete: "off",
      maxlength: 24,
    });
    const relation = h(
      "select",
      { name: "relation" },
      RELATIONS.map((r) => h("option", { value: r }, t(`me.relation.${r}`))),
    );
    const error = h("p", { class: "error-text", role: "alert" });
    const add = h(
      "button",
      { class: "btn primary xl", type: "submit" },
      icon("userPlus"),
      t("me.family.add"),
    );
    const form = h(
      "form",
      { class: "stack", novalidate: true },
      h("h2", {}, t("me.family.add")),
      h("label", { class: "field" }, t("me.family.phone"), phone),
      h("label", { class: "field" }, t("me.family.relation"), relation),
      error,
      add,
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const number = normalizePhone(phone.value);
      if (!number) {
        error.textContent = t("me.signin.badPhone");
        phone.focus();
        return;
      }
      error.textContent = "";
      add.disabled = true;
      void (async () => {
        try {
          // Her yes first, in her language (C4).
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
          error.textContent =
            err instanceof ApiErr && err.code === "invalid_body"
              ? t("me.signin.badPhone")
              : errorText(err, t);
        } finally {
          add.disabled = false;
        }
      })();
    });
    return h("section", { class: "card" }, form);
  };

  replace(
    ctx.el,
    h("h1", {}, icon("users"), " ", t("me.tile.family")),
    h("p", { class: "muted" }, t("me.family.intro")),
    h(
      "section",
      { class: "card stack" },
      members.length
        ? h("ul", { class: "me-lines" }, members.map(member))
        : h("p", { class: "muted" }, t("me.family.none")),
    ),
    self ? addForm() : h("p", { class: "small muted" }, t("me.family.selfOnly")),
  );
}
