import { reducedMotion } from "./ui.ts";

/**
 * The cover (docs/design.md). On the first page of a browser session and on every
 * reload of any page, the voice wave traces itself and "Dictora" wipes in, then the cover lifts (under 1.4 s in all).
 * Going forward into a role's pages (`coverTo`, from the start page), the navy cover slides up while the wave and the
 * word draw, the next page opens under it and the cover lifts there. Coming back (Switch role, the browser's Back)
 * shows no cover, and moving within a role's pages only crossfades (the team's review, 13 Dec). Reduced motion: no
 * cover at all.
 */
type ViewTransitionEvent = Event & {
  viewTransition?: {
    ready: Promise<void>;
    finished: Promise<void>;
    updateCallbackDone: Promise<void>;
    skipTransition(): void;
  } | null;
};

/** Set by `coverTo` as the page leaves under the cover. */
let leaving = false;

/**
 * Moving between pages crossfades (base.css `@view-transition`). When the browser skips that transition (the next page
 * is not ready to show, or another navigation starts), it rejects promises that no page code holds, which shows up as
 * an uncaught error. Holding them here keeps the console clean; the pages themselves are not affected.
 */
for (const type of ["pageswap", "pagereveal"]) {
  window.addEventListener(type, (e) => {
    const vt = (e as ViewTransitionEvent).viewTransition;
    if (!vt) return;
    void vt.ready.catch(() => undefined);
    void vt.finished.catch(() => undefined);
    void vt.updateCallbackDone.catch(() => undefined);
    // Leaving under the cover, the cover is the transition: a crossfade drew the next page's own moving parts (the
    // phone, the header) over the cover for a moment, between the two covers.
    if (type === "pageswap" && leaving) vt.skipTransition();
  });
}

const SEEN = "dictora:loaded";
const CARRY = "dictora:cover";
const EASE_IO = "cubic-bezier(0.77, 0, 0.175, 1)";
/** The slide up into a role; the wave and the word finish drawing as it lands (components.css `.cover.rise`). */
const RISE_MS = 420;
const SVG = "http://www.w3.org/2000/svg";

function session(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function art(word: boolean, draw: boolean): SVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 360 120");
  svg.setAttribute("aria-hidden", "true");
  const wave = document.createElementNS(SVG, "path");
  wave.setAttribute("class", draw ? "trace draw" : "trace");
  wave.setAttribute("pathLength", "1");
  wave.setAttribute("d", "M8 64c10 0 12-30 24-30s12 60 24 60 12-74 24-74 12 54 24 54c7 0 9-10 14-10");
  svg.append(wave);
  if (word) {
    const text = document.createElementNS(SVG, "text");
    text.setAttribute("x", "140");
    text.setAttribute("y", "80");
    // Drawn: the word wipes in with the wave. Not drawn (a cover carried from the last page): it is already there.
    text.setAttribute("class", draw ? "word" : "word still");
    text.textContent = "Dictora";
    svg.append(text);
  }
  return svg;
}

function coverEl(word: boolean, draw: boolean): HTMLElement {
  const c = document.createElement("div");
  c.className = "cover";
  c.setAttribute("aria-hidden", "true");
  c.append(art(word, draw));
  document.body.append(c);
  document.documentElement.classList.add("cover-up");
  return c;
}

function lift(c: HTMLElement, after: number, ms: number): void {
  window.setTimeout(() => {
    document.documentElement.classList.remove("cover-up");
    const away = c.animate([{ transform: "translateY(0)" }, { transform: "translateY(-100%)" }], {
      duration: ms,
      easing: EASE_IO,
      fill: "forwards",
    });
    void away.finished.then(() => c.remove());
  }, after);
}

/** How this page was reached: "reload", "navigate" or "back_forward" (Navigation Timing). */
function reached(): string {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return nav?.type ?? "navigate";
  } catch {
    return "navigate";
  }
}

/**
 * Call first thing on every page: the full cover on the first page of a session and on every reload, or the end of
 * a cover carried from the start page. The page's script holds the first frame until it has run (vite.config.ts), so
 * a carried cover is up before anything shows. Coming back and moving within a role's pages show none.
 */
export function bootCover(): void {
  const store = session();
  const carried = store?.getItem(CARRY) === "1";
  store?.removeItem(CARRY);
  if (reducedMotion()) return;
  if (carried) return lift(coverEl(true, false), 260, 520);
  const first = !store?.getItem(SEEN);
  store?.setItem(SEEN, "1");
  if (first || reached() === "reload") lift(coverEl(true, true), 820, 560);
}

/**
 * Back and Forward can bring a page out of the browser's back/forward cache exactly as it was left: the start page
 * under the cover that `coverTo` raised on the way out, with no page code running again. Coming back shows
 * no cover: it goes at once, before the page is drawn again, and the carried cover is forgotten so the next page that
 * loads does not lift one that is not there.
 */
window.addEventListener("pageshow", (e) => {
  if (!e.persisted) return;
  leaving = false;
  session()?.removeItem(CARRY);
  document.documentElement.classList.remove("cover-up");
  for (const c of document.querySelectorAll<HTMLElement>(".cover")) c.remove();
});

/**
 * Forward into a role's pages (`url`, from the start page): the cover slides up while the wave and the word draw, the
 * page changes with no crossfade, and the next page lifts the same cover.
 */
export function coverTo(url: string): void {
  if (reducedMotion()) {
    location.href = url;
    return;
  }
  const c = coverEl(true, true);
  c.classList.add("rise");
  const up = c.animate([{ transform: "translateY(100%)" }, { transform: "translateY(0)" }], {
    duration: RISE_MS,
    easing: EASE_IO,
    fill: "forwards",
  });
  void up.finished.then(() => {
    session()?.setItem(CARRY, "1");
    leaving = true;
    location.href = url;
  });
}
