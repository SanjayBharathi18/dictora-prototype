import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/doctor.css";
import { initShell } from "../lib/shell.ts";
import { boot } from "../lib/boot.ts";
import { $, replace } from "../lib/dom.ts";
import { withTransition } from "../lib/ui.ts";
import { render as renderList } from "./list-view.ts";
import { render as renderPatient } from "./patient-view.ts";
import { render as renderSession } from "./session-view.ts";

/**
 * The doctor's patients. Hash routes: `#/` the list, `#/patient/:id` one patient's sessions,
 * `#/session/:id?tab=rx` one session. Each screen is a view file; this page only picks one and crossfades to it.
 */
const cfg = await boot(() => initShell("patients"));
const main = $("#main");
let first = true;

async function route(): Promise<void> {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path = "", qs = ""] = raw.split("?");
  const [view, id] = path.split("/");
  const screen =
    view === "patient" && id
      ? await renderPatient(decodeURIComponent(id))
      : view === "session" && id
        ? await renderSession(decodeURIComponent(id), new URLSearchParams(qs).get("tab") ?? "summary")
        : await renderList(cfg.clinic.name);
  const moved = !first;
  first = false;
  const show = () => {
    replace(main, screen);
    window.scrollTo(0, 0);
    // A keyboard or screen-reader user lands on the new screen's title, not at the top of the page.
    if (moved) main.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  };
  if (moved) withTransition(show);
  else show();
}

window.addEventListener("hashchange", () => void boot(route));
await boot(route);
