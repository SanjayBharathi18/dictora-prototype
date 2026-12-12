import { ApiErr } from "./api.ts";
import { h, replace } from "./dom.ts";

/**
 * Runs one start-up step of a page. If it fails, the page says why with a Retry button instead of
 * staying blank, and start-up stops there (BUG-036). Covers a stopped server, a venue Wi-Fi login
 * page and a visit that no longer exists.
 */
export async function boot<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (err) {
    showBootError(err);
    return new Promise<T>(() => undefined); // start-up stops here; the card stays
  }
}

function showBootError(err: unknown): void {
  const network =
    !(err instanceof ApiErr) || err.status === 0 || err.code === "bad_response" || err.status >= 500;
  const where = document.querySelector("main") ?? document.body;
  replace(
    where,
    h(
      "section",
      { class: "card boot-error", role: "alert" },
      h("h1", {}, network ? "Can't reach Dictora" : "This page couldn't open"),
      h(
        "p",
        {},
        network
          ? "Check the Wi-Fi, then Retry. On venue Wi-Fi, open any web page first to finish the Wi-Fi login."
          : err instanceof ApiErr
            ? `${err.message} ${err.hint}`
            : "Something went wrong.",
      ),
      network && err instanceof ApiErr ? h("p", { class: "muted" }, err.message) : null,
      h(
        "div",
        { class: "row" },
        h("button", { class: "btn primary", type: "button", onclick: () => location.reload() }, "Retry"),
        location.pathname === "/doctor/"
          ? null
          : h("a", { class: "btn ghost", href: "/" }, "Back to the start page"),
      ),
    ),
  );
}
