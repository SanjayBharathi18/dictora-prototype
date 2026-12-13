import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/start.css";
import { bootCover, coverTo } from "../lib/cover.ts";
import { logoMark } from "../lib/brand.ts";
import { $, h, icon, replace, type IconName } from "../lib/dom.ts";
import { words } from "../lib/ui.ts";
import { ROLE_HOME, setRole, type Role } from "../lib/role.ts";

/**
 * The start page: the line, what Dictora is,
 * and "Continue as" with one row per role. A role row keeps the role in this tab and moves to that role's own screens
 * under the cover, so a doctor never sees the pharmacy board and a patient never sees the queue. Nothing here is
 * remembered from an earlier visit, and the page shows no data, so it carries no badges: each role's pages do.
 */
bootCover();

const ROLES: { role: Role; title: string; icon: IconName; line: string }[] = [
  {
    role: "patient",
    title: "Patient or family",
    icon: "users",
    line: "Records, reminders and answers in your language",
  },
  { role: "doctor", title: "Doctor", icon: "stethoscope", line: "Speak the consult, then sign the record" },
  {
    role: "pharmacy",
    title: "Pharmacy",
    icon: "store",
    line: "Doctor-verified prescriptions that patients send",
  },
];

/** Into a role: keep it in this tab, then go under the cover. A new-tab click keeps the browser's own behaviour. */
function enter(role: Role) {
  return (e: Event) => {
    setRole(role);
    const m = e as MouseEvent;
    if (m.metaKey || m.ctrlKey || m.shiftKey || m.altKey || m.button > 0) return;
    e.preventDefault();
    coverTo(ROLE_HOME[role]);
  };
}

function roleRow(r: (typeof ROLES)[number], i: number): HTMLElement {
  return h(
    "a",
    {
      class: "role enter",
      style: `--d:${300 + i * 60}`,
      href: ROLE_HOME[r.role],
      "aria-labelledby": `role-${r.role}`,
      "aria-describedby": `role-${r.role}-line`,
      onclick: enter(r.role),
    },
    h("span", { class: "ri", "aria-hidden": "true" }, icon(r.icon)),
    h(
      "span",
      {},
      h("b", { id: `role-${r.role}` }, r.title),
      h("span", { class: "d", id: `role-${r.role}-line` }, r.line),
    ),
    h("span", { class: "go", "aria-hidden": "true" }, icon("right")),
  );
}

replace(
  $("#site"),
  h("div", { class: "texture", "aria-hidden": "true" }),
  h("header", { class: "site-head" }, h("a", { class: "logo", href: "/" }, logoMark(), "Dictora")),
  h(
    "main",
    { class: "hero" },
    h(
      "div",
      { class: "statement" },
      h(
        "h1",
        { class: "reveal" },
        ...words("The doctor speaks."),
        h("br"),
        ...words("Dictora understands.", 3),
        h("br"),
        h("span", { class: "own" }, ...words("You own the record.", 6)),
      ),
      h(
        "p",
        { class: "lead enter", style: "--d:520" },
        h("strong", {}, "Voice-first clinical records for India."),
        " Doctors spend the consultation with the patient, not the keyboard. Patients leave with a record they can read, hear and share, in their own language.",
      ),
    ),
    h(
      "section",
      { class: "roles", "aria-labelledby": "roles-title" },
      h("h2", { id: "roles-title" }, "Continue as"),
      ROLES.map(roleRow),
    ),
  ),
);
