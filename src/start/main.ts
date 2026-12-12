import "@fontsource-variable/inter";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/roles.css";
import { $, h, icon, replace, type IconName } from "../lib/dom.ts";
import { getRole, ROLE_HOME, setRole, type Role } from "../lib/role.ts";

/**
 * The start page (CH-18): the app asks who is using it, then opens that role's own screens. Each role's
 * pages keep to that role, so a doctor never sees the pharmacy board and a patient never sees the queue.
 */
const ROLES: { role: Role; title: string; icon: IconName; blurb: string; steps: string[] }[] = [
  {
    role: "patient",
    title: "Patient",
    icon: "heart",
    blurb: "Your own visits, prescriptions and the pharmacies near you.",
    steps: [
      "My records and visit history",
      "Summary, details and prescription",
      "Pharmacies that have my medicines",
    ],
  },
  {
    role: "doctor",
    title: "Doctor",
    icon: "stethoscope",
    blurb: "Your patients, their sessions and prescriptions.",
    steps: [
      "Patients and today's queue",
      "Each patient's session record",
      "New session by voice, then prescription",
    ],
  },
  {
    role: "pharmacy",
    title: "Pharmacy",
    icon: "pill",
    blurb: "Orders from patients, and prescriptions ready to fill.",
    steps: [
      "Orders that patients send you",
      "Accept, mark what is missing, mark ready",
      "Walk-in prescriptions and dispensing",
    ],
  },
];

replace(
  $("#start-header"),
  h("span", { class: "brand" }, h("span", { class: "mark" }, icon("mic")), "Dictora"),
);

const last = getRole();
replace(
  $("#main"),
  h(
    "div",
    { class: "stack" },
    h(
      "div",
      { class: "role-hero" },
      h("h1", {}, "Who is using Dictora?"),
      h("p", { class: "muted" }, "Each role sees only its own screens. You can switch at any time."),
    ),
    h(
      "div",
      { class: "role-grid" },
      ROLES.map((r) =>
        h(
          "a",
          { class: "card role-card", href: ROLE_HOME[r.role], onclick: () => setRole(r.role) },
          h("span", { class: "role-icon" }, icon(r.icon)),
          h("h2", {}, r.title),
          h("p", { class: "muted" }, r.blurb),
          h(
            "ul",
            { class: "role-steps" },
            r.steps.map((s) => h("li", {}, s)),
          ),
          h(
            "span",
            { class: r.role === last ? "btn primary" : "btn" },
            r.role === last ? "Continue as " : "Open as ",
            r.title.toLowerCase(),
            icon("right"),
          ),
        ),
      ),
    ),
  ),
);
