import { h } from "../../lib/dom.ts";
import { fmtDate, fmtTime } from "../../lib/format.ts";
import { reducedMotion } from "../../lib/ui.ts";
import type { State } from "../store.ts";

/** Who signs: the signed-in doctor, else the clinic's doctor from the config. */
export type Signer = { name: string; qualification: string; regNo: string };

const SVG = "http://www.w3.org/2000/svg";
// One pen stroke, drawn as a line so it can be traced in (pathLength 1000).
const SIGNATURE =
  "M6 58c10-2 14-30 22-34 6-3 4 22 0 30 8-16 18-34 24-30 5 4-6 26-2 28 6 2 12-20 18-18 4 2-2 14 2 16 5 2 9-12 14-12 3 0 1 8 5 8 6 0 9-10 15-14 3-2 6 0 5 4-2 6-10 10-6 12 6 2 18-10 26-8 6 2 2 8 8 8 10 0 22-8 40-10";

function signature(name: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 220 80");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${name}'s signature`);
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", SIGNATURE);
  path.setAttribute("pathLength", "1000");
  svg.append(path);
  return svg;
}

/** The doctor's signature, name and registration, and the green stamp with the time the note was confirmed. */
export function signedBlock(s: State, doctor: Signer): HTMLElement {
  const at = s.visit.confirmedAt;
  return h(
    "div",
    { class: "sign" },
    signature(doctor.name),
    h(
      "div",
      { class: "signer" },
      h("b", {}, doctor.name),
      h("br"),
      h("span", { class: "why" }, [doctor.qualification, doctor.regNo].filter(Boolean).join(", ")),
    ),
    h(
      "div",
      { class: "stamp" },
      "Doctor-verified",
      at ? h("small", {}, `${fmtDate(at)}, ${fmtTime(at)}`) : null,
    ),
  );
}

/** The pen traces the signature, then the stamp lands: once, just after the doctor confirms. */
export function playSigning(block: Element): void {
  if (reducedMotion()) return;
  const ease = getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim() || "ease-out";
  block.querySelector("path")?.animate([{ strokeDashoffset: 1000 }, { strokeDashoffset: 0 }], {
    duration: 1400,
    easing: "cubic-bezier(0.2, 0.2, 0.8, 0.9)",
    fill: "backwards",
  });
  block.querySelector(".stamp")?.animate(
    [
      { opacity: 0, transform: "scale(1.9)" },
      { opacity: 1, transform: "scale(0.94)", offset: 0.6 },
      { opacity: 1, transform: "scale(1)" },
    ],
    { duration: 520, delay: 1350, easing: ease, fill: "backwards" },
  );
}
