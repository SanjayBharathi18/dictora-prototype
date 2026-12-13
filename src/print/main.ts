import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";
import QRCode from "qrcode";
import { api } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { shareLink } from "../lib/share-link.ts";
import { $, h, icon, param, replace } from "../lib/dom.ts";
import { getRole, ROLE_HOME } from "../lib/role.ts";
import { withTransition } from "../lib/ui.ts";
import type { AppConfig } from "../../shared/schemas/api.ts";
import { createSheets, type Loaded, type Sheet } from "./sheets.ts";

type Doc = Sheet | "all";

const visitId = param("visit") ?? "";
const lang = param("lang");
const [cfg, data] = await boot(() =>
  Promise.all([
    api<AppConfig>("GET", "/config"),
    api<Loaded>("GET", `/visits/${encodeURIComponent(visitId)}`),
  ]),
);
// A patient's tab (her Download PDF in Nearby) shows her prescription only: no back link to a role she does not
// have, no switch to the hospital's sheets.
const role = getRole();
const patient = role === "patient";
const shareUrl = data.visit.shareCode ? shareLink(cfg, data.visit.shareCode) : null;
// Dark on white, whatever the screen look: the QR prints black on paper.
const qr = shareUrl
  ? await QRCode.toDataURL(shareUrl, { margin: 0, width: 240, color: { dark: "#000000", light: "#ffffff" } })
  : null;
const sheets = createSheets(cfg, data, qr);

/** The documents this visit has; "All" prints each, one per page, when there are two or more. */
const available: [Sheet, string][] = (
  [
    ["rx", "Prescription", true],
    ["lab", "Lab / scan slip", data.note.plan.investigations.length > 0],
    ["nursing", "Nursing orders", data.note.plan.nursing.length > 0],
    ["patient", "Patient sheet", data.locked], // made from the confirmed note only
  ] as [Sheet, string, boolean][]
)
  .filter(([, , show]) => show)
  .map(([id, label]): [Sheet, string] => [id, label]);
const choices: [Doc, string][] = patient
  ? []
  : [...available, ...(available.length > 1 ? [["all", "All"] as [Doc, string]] : [])];

// An unknown document, or one this visit does not have, prints the prescription, and the switch shows that.
// The patient sheet still opens for a draft, to say why it cannot be made yet.
const asked = patient ? "rx" : (param("doc") ?? "rx");
let doc: Doc = choices.some(([id]) => id === asked) || asked === "patient" ? (asked as Doc) : "rx";

/** Each document's page title names the saved PDF. */
const titles: Record<Doc, string> = {
  rx: sheets.ids.rx,
  lab: sheets.ids.lab,
  nursing: sheets.ids.nursing,
  patient: `${sheets.ids.rx} patient sheet`,
  all: `${sheets.ids.rx} all sheets`,
};

// Back to where this role works: a pharmacy counter prints from its orders, a doctor from the queue.
const back = $("#print-back") as HTMLAnchorElement;
const counter = role === "pharmacy";
back.href = ROLE_HOME[counter ? "pharmacy" : "doctor"];
replace(back, icon("left"), counter ? "Orders" : "Queue");

const built = new Map<Sheet, Promise<HTMLElement>>();
const build = (s: Sheet) => {
  if (!built.has(s))
    built.set(
      s,
      Promise.resolve(
        s === "rx"
          ? sheets.rx()
          : s === "lab"
            ? sheets.lab()
            : s === "nursing"
              ? sheets.nursing()
              : sheets.patient(lang ?? data.patient.preferredLanguage),
      ),
    );
  return built.get(s)!;
};

const buttons = choices.map(([id, label]) =>
  h("button", { type: "button", "data-doc": id, onclick: () => void show(id, true) }, label),
);
replace($("#doc-switch"), buttons);
if (patient) {
  back.remove();
  $("#doc-switch").remove();
}

let shown = 0;
async function show(next: Doc, animate: boolean): Promise<void> {
  doc = next;
  const turn = ++shown;
  for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset["doc"] === next));
  const main = $("#sheet");
  main.setAttribute("aria-busy", "true");
  const els = await Promise.all((next === "all" ? available.map(([id]) => id) : [next]).map(build));
  if (turn !== shown) return; // a later choice won
  const swap = () => replace(main, els);
  if (animate) withTransition(swap, "print");
  else swap();
  main.removeAttribute("aria-busy");
  const q = new URLSearchParams({ visit: visitId });
  if (lang) q.set("lang", lang);
  q.set("doc", next);
  history.replaceState(null, "", `/print/?${q.toString()}`);
  document.title = `${titles[next]} | ${data.patient.name}`;
}

const printBtn = $("#print-btn");
printBtn.prepend(icon("printer"));
printBtn.addEventListener("click", () => {
  void api("POST", `/visits/${visitId}/audit`, { type: "print", payload: { doc } }).catch(() => undefined);
  window.print();
});

await show(doc, false);
if (param("auto") === "1") setTimeout(() => window.print(), 400);
