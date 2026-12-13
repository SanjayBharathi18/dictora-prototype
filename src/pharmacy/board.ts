import { api } from "../lib/api.ts";
import { h, icon, replace } from "../lib/dom.ts";
import { toast } from "../lib/toast.ts";
import { cssMs, reducedMotion, rollNumber, withTransition, words } from "../lib/ui.ts";
import type { PharmacyOrder } from "../../shared/schemas/orders.ts";
import { createOrderTile, isClosed, type OrderTile, type TileCtx } from "./orders.ts";

const GROUPS = [
  { id: "new", label: "New", status: "new" },
  { id: "preparing", label: "Preparing", status: "accepted" },
  { id: "ready", label: "Ready to collect", status: "ready" },
] as const;

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(
      new Date(),
    ),
  );
  return hour < 12 ? "Good morning." : hour < 17 ? "Good afternoon." : "Good evening.";
}

/** Puts `els` in `parent` in order, touching the DOM only when the order changed (a move would drop focus). */
function setChildren(parent: Element, els: Element[]): void {
  const same = parent.children.length === els.length && els.every((el, i) => parent.children[i] === el);
  if (!same) parent.replaceChildren(...els);
}

/** A new order rises into place, as a new patient does in the doctor's queue. */
function arrive(el: Element): void {
  if (reducedMotion()) return;
  const ease = getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim() || "ease-out";
  el.animate(
    [
      { opacity: 0, transform: "translateY(12px) scale(0.97)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 420, easing: ease },
  );
}

/** How long an order takes to open or fold (--m-slow), so the window scrolls once it is open. */
const openMs = () => cssMs("--m-slow", 320);

/**
 * The pharmacy board in the doctor's queue layout: a greeting with the count of new orders, then the orders
 * across the page (New, Preparing, Ready to collect, then Done, folded). A row opens its order right below it, one at
 * a time; N opens the next new order and Escape closes the open one. Every pharmacy's orders show here, as a counter
 * has no sign-in yet.
 */
export function createBoard(els: { greet: HTMLElement; lists: HTMLElement }) {
  let orders: PharmacyOrder[] = [];
  let shown = "";
  let seen: Set<string> | null = null;
  let openId: string | null = null;
  let hint = false;
  const tiles = new Map<string, OrderTile>();
  const newCount = h("b", { class: "count-roll" });
  const tail = h("span", { class: "wd", style: "--d:240" });

  const ctx: TileCtx = {
    reload: (opts) => load(opts),
    toggle: (id) => open(openId === id ? null : id),
  };

  replace(
    els.greet,
    h("p", { class: "dhello reveal" }, ...words(greeting())),
    h(
      "p",
      { class: "reveal" },
      ...words("New orders:", 2, 45),
      " ",
      newCount,
      h("span", { class: "wd", style: "--d:180" }, "."),
      " ",
      tail,
    ),
  );

  const groups = GROUPS.map((g) => {
    const count = h("span", { class: "n" });
    const list = h("ul", { class: "qlist", "aria-labelledby": `g-${g.id}` });
    const none =
      g.id === "new"
        ? h("p", { class: "qnone" }, "No new orders. They show here as patients send them.")
        : null;
    const box = h(
      "div",
      { class: "qgroup" },
      h("h2", { class: "qlabel", id: `g-${g.id}` }, g.label, count),
      list,
      none,
    );
    return { ...g, box, count, list, none };
  });
  const doneCount = h("span", { class: "n" });
  const doneList = h("ul", { class: "qlist quiet", "aria-labelledby": "g-done" });
  const done = h(
    "details",
    { class: "done" },
    h("summary", {}, h("span", { id: "g-done" }, "Done"), doneCount, icon("expand")),
    doneList,
  );
  done.hidden = true;
  replace(els.lists, ...groups.map((g) => g.box), done);

  /** Opens an order below its row and closes the one that was open; `null` closes it. */
  function open(id: string | null): void {
    const was = openId;
    openId = id && orders.some((o) => o.id === id) ? id : null;
    for (const o of orders) if (o.id === was || o.id === openId) tiles.get(o.id)?.update(o, o.id === openId);
    const t = openId ? tiles.get(openId) : null;
    if (t) reveal(t);
  }

  /** Once an order is open, the window scrolls just enough to show it, its row staying under the header. */
  function reveal(t: OrderTile): void {
    window.setTimeout(() => {
      if (!t.el.isConnected) return;
      const r = t.el.getBoundingClientRect();
      const top = (document.getElementById("app-header")?.getBoundingClientRect().bottom ?? 0) + 12;
      // Up when the row is under the header; else down until the order's end shows, never past its row.
      const by =
        r.top < top ? r.top - top : Math.max(0, Math.min(r.bottom - window.innerHeight + 16, r.top - top));
      if (by) window.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" });
    }, openMs() + 30);
  }

  /** The order's tile, made the first time and updated after. */
  function tileFor(o: PharmacyOrder): HTMLLIElement {
    let t = tiles.get(o.id);
    if (!t) {
      t = createOrderTile(ctx, o);
      tiles.set(o.id, t);
    }
    t.update(o, o.id === openId);
    return t.el;
  }

  /**
   * Focus that a move lost goes back where it was, else to the order's own row, else to the first open order, else to
   * Done (an order that went to Done, folded, can't hold it).
   */
  function restoreFocus(el: HTMLElement | null, id: string | undefined): void {
    if (!el || els.lists.contains(document.activeElement)) return;
    const tries: (() => void)[] = [
      () => el.isConnected && el.focus({ preventScroll: true }),
      () => (id ? tiles.get(id)?.focus() : undefined),
      () => els.lists.querySelector<HTMLElement>(".qlist:not(.quiet) .qrow")?.focus({ preventScroll: true }),
      () => done.querySelector("summary")?.focus({ preventScroll: true }),
    ];
    for (const attempt of tries) {
      attempt();
      if (els.lists.contains(document.activeElement)) return;
    }
  }

  function render(): void {
    const firstLook = seen === null;
    const arrived = firstLook ? [] : orders.filter((o) => o.status === "new" && !seen?.has(o.id));
    if (openId && !orders.some((o) => o.id === openId)) openId = null;
    const focused = els.lists.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : null;
    const focusedId = focused?.closest<HTMLElement>(".otile")?.dataset["id"];

    for (const g of groups) {
      const rows = orders.filter((o) => o.status === g.status);
      setChildren(g.list, rows.map(tileFor));
      g.list.hidden = !rows.length;
      if (g.none) g.none.hidden = rows.length > 0;
      g.box.hidden = !rows.length && !g.none;
      g.count.textContent = rows.length ? String(rows.length) : "";
      g.count.hidden = !rows.length;
    }
    // Done: the latest first.
    const closed = orders
      .filter((o) => isClosed(o.status))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    setChildren(doneList, closed.map(tileFor));
    done.hidden = !closed.length;
    doneCount.textContent = String(closed.length);
    for (const id of [...tiles.keys()]) if (!orders.some((o) => o.id === id)) tiles.delete(id);
    restoreFocus(focused, focusedId);

    const waiting = orders.filter((o) => o.status === "new").length;
    rollNumber(newCount, waiting);
    if (hint !== waiting > 0) {
      hint = waiting > 0;
      replace(tail, hint ? ["Press ", h("kbd", {}, "N"), " to open the next."] : "");
    }
    seen = new Set(orders.map((o) => o.id));
    for (const o of arrived) {
      const el = tiles.get(o.id)?.el;
      if (el) arrive(el);
      toast(`New order from ${o.patient.firstName}.`);
    }
  }

  /**
   * Loads the orders; draws again only when something changed (or `force`). `animate` glides the tiles to their new
   * lists (a step moved one); `close` closes the open order first (it is collected or rejected).
   */
  async function load(opts: { animate?: boolean; force?: boolean; close?: boolean } = {}): Promise<void> {
    const res = await api<{ orders: PharmacyOrder[] }>("GET", "/pharmacy/orders");
    const json = JSON.stringify(res.orders);
    if (json === shown && !opts.force && !opts.animate && !opts.close) return;
    const drawn = seen !== null;
    shown = json;
    // A collected or rejected order folds away first; then its tile goes to Done.
    if (opts.close && openId) {
      open(null);
      await new Promise((done) => window.setTimeout(done, openMs()));
    }
    // Oldest first, as a queue: the top row of New is the next order to fill.
    orders = [...res.orders].reverse();
    if (opts.animate && drawn) withTransition(render, "pharmacy");
    else render();
    // An order that moved on stays open in its new list: the window follows it if it left the screen.
    const moved = opts.animate && openId ? tiles.get(openId) : null;
    if (moved) reveal(moved);
  }

  // N opens the next new order, as in the doctor's queue; Escape closes the open one.
  document.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (t.closest("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]"))
      return;
    if (e.key === "n" || e.key === "N") {
      const next = orders.find((o) => o.status === "new" && o.id !== openId);
      if (!next) {
        toast("No new orders.");
        return;
      }
      e.preventDefault();
      open(next.id);
      tiles.get(next.id)?.focus();
    } else if (e.key === "Escape" && openId) {
      const t = tiles.get(openId);
      open(null);
      t?.focus();
    }
  });

  return { load };
}
