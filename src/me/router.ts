/**
 * Hash routes of the patient app: `#/<view>?a=b`. Pure, so it is tested without a browser.
 *
 *   parseRoute("#/visit?id=v1") → { view: "visit", params: { id: "v1" } }
 *   routeHref("visit", { id: "v1" }) → "#/visit?id=v1"
 */
export type Route = { view: string; params: Record<string, string> };

/** The view when the hash names none. */
export const HOME = "home";

const VIEW_RE = /^[a-z][a-z0-9-]{0,39}$/;

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#\/?/, "");
  const q = raw.indexOf("?");
  const name = (q < 0 ? raw : raw.slice(0, q)).trim().toLowerCase();
  const params: Record<string, string> = {};
  if (q >= 0) for (const [k, v] of new URLSearchParams(raw.slice(q + 1))) params[k] = v;
  return { view: VIEW_RE.test(name) ? name : HOME, params };
}

export function routeHref(view: string, params: Record<string, string> = {}): string {
  const q = new URLSearchParams(params).toString();
  return `#/${view}${q ? `?${q}` : ""}`;
}

/** The views that live inside My record: a visit, and adding a report. */
const IN_RECORD = new Set(["visit", "upload"]);

/**
 * Where Back goes when there is no earlier screen in this tab (a link opened straight on a visit): one
 * item → its list (Add a report); a visit or Add a report → My record; anything else → home.
 */
export function parentHref(route: Route): string {
  if (route.view === "upload" && route.params["item"]) return routeHref("upload");
  if (IN_RECORD.has(route.view)) return routeHref("record");
  return routeHref(HOME);
}
