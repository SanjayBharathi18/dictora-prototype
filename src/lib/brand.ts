/**
 * The Dictora mark (docs/design.md): a navy rounded square with a lime voice wave, the logo. Drawn with
 * classes, so its colours come from tokens.css (`.logo-mark` in components.css).
 */
const SVG = "http://www.w3.org/2000/svg";

/** The voice wave inside the mark, in a 48-unit box. */
const WAVE = "M9 25c3 0 3.5-9 7-9s3.5 18 7 18 3.5-22 7-22 3.5 16 7 16c2 0 2.5-3 4-3";

export function logoMark(): SVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("class", "logo-mark");
  svg.setAttribute("aria-hidden", "true");
  const box = document.createElementNS(SVG, "rect");
  for (const [k, v] of Object.entries({ x: "1", y: "1", width: "46", height: "46", rx: "14" }))
    box.setAttribute(k, v);
  const wave = document.createElementNS(SVG, "path");
  wave.setAttribute("d", WAVE);
  svg.append(box, wave);
  return svg;
}

/** The wordmark as a link: the mark and "Dictora". */
export function brandLink(href: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.className = "brand";
  a.href = href;
  a.setAttribute("aria-label", "Dictora home");
  a.append(logoMark(), "Dictora");
  return a;
}
