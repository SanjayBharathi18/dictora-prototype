import "../styles/boards.css";
import "../styles/roles.css";
import { initShell } from "../lib/shell.ts";
import { boot } from "../lib/boot.ts";
import { $ } from "../lib/dom.ts";
import { render as renderList } from "./list-view.ts";
import { render as renderPatient } from "./patient-view.ts";
import { render as renderSession } from "./session-view.ts";

/**
 * The doctor's patients (CH-18). Hash routes: `#/` the list · `#/patient/:id` one patient's sessions ·
 * `#/session/:id?tab=rx` one session. Each screen is a view file; this page only picks one.
 */
await boot(() => initShell("patients"));
const main = $("#main");

async function route(): Promise<void> {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path = "", qs = ""] = raw.split("?");
  const [view, id] = path.split("/");
  if (view === "patient" && id) await renderPatient(main, decodeURIComponent(id));
  else if (view === "session" && id)
    await renderSession(main, decodeURIComponent(id), new URLSearchParams(qs).get("tab") ?? "summary");
  else await renderList(main);
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", () => void boot(route));
await boot(route);
