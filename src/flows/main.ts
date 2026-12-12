import "@fontsource-variable/inter";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/boards.css";
import "../styles/roles.css";
import { $, h, icon, replace, type IconName } from "../lib/dom.ts";
import { DOCTOR, MY_PHARMACY, ME, patientOf, pharmacyOf } from "./data.ts";
import { getRole, resetDemo, setRole, type Role } from "./store.ts";
import * as doctor from "./doctor.ts";
import * as patient from "./patient.ts";
import * as pharmacy from "./pharmacy.ts";

/**
 * Role-flow prototype (CH-18). The app starts by asking who you are. Each role then lives in its own
 * shell: its own header, its own links, its own screens. A route that belongs to another role sends you
 * back to the role picker, so the roles never overlap.
 *
 * Routes (hash): `#/` picker · `#/doctor…` · `#/patient…` · `#/pharmacy…`
 */

type Nav = { href: string; label: string; match: (r: string) => boolean }[];
type Shell = { label: string; who: () => string; icon: IconName; nav: Nav };

const SHELLS: Record<Role, Shell> = {
  patient: { label: "Patient", who: () => patientOf(ME).name, icon: "heart", nav: patient.patientNav },
  doctor: { label: "Doctor", who: () => `${DOCTOR.name}`, icon: "stethoscope", nav: doctor.doctorNav },
  pharmacy: {
    label: "Pharmacy",
    who: () => pharmacyOf(MY_PHARMACY).name,
    icon: "pill",
    nav: pharmacy.pharmacyNav,
  },
};

const header = $("#flow-header");
const main = $("#main");

function pickRole(): HTMLElement {
  const card = (role: Role, blurb: string, steps: string[]) =>
    h(
      "a",
      {
        class: "card role-card",
        href: `#/${role}`,
        onclick: () => setRole(role),
      },
      h("span", { class: "role-icon" }, icon(SHELLS[role].icon)),
      h("h2", {}, SHELLS[role].label),
      h("p", { class: "muted" }, blurb),
      h(
        "ol",
        { class: "role-steps" },
        steps.map((s) => h("li", {}, s)),
      ),
      h("span", { class: "btn primary" }, `Continue as ${SHELLS[role].label.toLowerCase()}`, icon("right")),
    );
  return h(
    "div",
    { class: "stack" },
    h(
      "div",
      { class: "role-hero" },
      h("p", { class: "eyebrow" }, "Dictora"),
      h("h1", {}, "Who is using the app?"),
      h(
        "p",
        { class: "muted" },
        "Each role sees only its own screens. You can switch at any time; the demo keeps the orders you send.",
      ),
    ),
    h(
      "div",
      { class: "role-grid" },
      card("patient", "Your own visits, prescriptions and the pharmacies near you.", [
        "My records",
        "Visit: summary, details, prescription",
        "Pharmacies with my medicines",
        "Send and follow an order",
      ]),
      card("doctor", "Your patients, their sessions and prescriptions.", [
        "Patients list",
        "Patient → sessions",
        "Session: summary, record, prescription",
        "New session by voice",
      ]),
      card("pharmacy", "The orders that patients send you.", [
        "Orders board",
        "Check stock, accept",
        "Mark ready, mark collected",
        "Stock list",
      ]),
    ),
    h(
      "button",
      {
        class: "btn ghost sm",
        type: "button",
        onclick: () => {
          resetDemo();
          location.reload();
        },
      },
      icon("reset"),
      "Reset demo orders",
    ),
  );
}

function renderHeader(role: Role | null, route: string): void {
  if (!role) {
    replace(
      header,
      h("a", { class: "brand", href: "#/" }, h("span", { class: "mark" }, icon("mic")), "Dictora"),
      h("span", { class: "badge" }, "Demo data · UI flow prototype"),
    );
    return;
  }
  const s = SHELLS[role];
  replace(
    header,
    h("a", { class: "brand", href: `#/${role}` }, h("span", { class: "mark" }, icon(s.icon)), "Dictora"),
    h("span", { class: "role-tag", "data-role": role }, s.label, " · ", s.who()),
    h(
      "nav",
      { "aria-label": `${s.label} menu` },
      s.nav.map((n) => h("a", { href: n.href, "aria-current": n.match(route) ? "page" : null }, n.label)),
    ),
    h(
      "div",
      { class: "header-tools" },
      h("span", { class: "badge" }, "Demo data"),
      h("a", { class: "btn sm", href: "#/", onclick: () => setRole(null) }, icon("users"), "Switch role"),
    ),
  );
}

type Handler = (parts: string[], query: URLSearchParams) => HTMLElement;

const ROUTES: Record<Role, Handler> = {
  doctor: ([, a, b, c], q) =>
    a === "patient" && b
      ? doctor.patient(b)
      : a === "session" && b && c === "rx"
        ? doctor.prescription(b)
        : a === "session" && b
          ? doctor.session(b)
          : a === "queue"
            ? doctor.queue()
            : a === "new"
              ? doctor.newSession(q.get("patient"))
              : doctor.patients(),
  patient: ([, a, b]) =>
    a === "records"
      ? patient.records()
      : a === "visit" && b
        ? patient.visit(b)
        : a === "nearby"
          ? patient.nearby(b ?? "")
          : a === "order" && b
            ? patient.order(b)
            : a === "orders"
              ? patient.myOrders()
              : patient.home(),
  pharmacy: ([, a, b]) =>
    a === "order" && b ? pharmacy.order(b) : a === "stock" ? pharmacy.stock() : pharmacy.board(),
};

function render(): void {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path = "", qs = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  const wanted = parts[0] as Role | undefined;
  const role = getRole();
  const known = wanted === "doctor" || wanted === "patient" || wanted === "pharmacy";

  // The picker is the start. A role's pages open only for that role.
  if (!known || wanted !== role) {
    if (known && !role) {
      // A shared deep link with no role chosen yet: take the role it names.
      setRole(wanted);
      return render();
    }
    renderHeader(null, "");
    replace(main, pickRole());
    document.title = "Dictora · Choose your role";
    return;
  }
  renderHeader(role, path);
  replace(main, ROUTES[role](parts, new URLSearchParams(qs)));
  document.title = `Dictora · ${SHELLS[role].label}`;
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", render);
render();
