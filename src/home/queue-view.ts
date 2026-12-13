import type { AppConfig, QueueRow, QueueStats } from "../../shared/schemas/api.ts";
import { $, h, icon } from "../lib/dom.ts";
import { fmtDate, fmtDuration, fmtTime } from "../lib/format.ts";
import { dateTimeText } from "../../shared/record/share-ui.ts";
import { flip, reducedMotion, rollNumber, words } from "../lib/ui.ts";
import { greetLine, nextText, rowFacts, type QueueLayout, waitText } from "./queue-model.ts";

const hourInIndia = () =>
  Number(
    new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(
      new Date(),
    ),
  );

/** Runs `fn` once the first-load cover has lifted (at once when there is none). */
function afterCover(fn: () => void): void {
  const root = document.documentElement;
  if (!root.classList.contains("cover-up")) return fn();
  const watch = new MutationObserver(() => {
    if (root.classList.contains("cover-up")) return;
    watch.disconnect();
    fn();
  });
  watch.observe(root, { attributes: true, attributeFilter: ["class"] });
}

const consultHref = (r: QueueRow) => `/consult/?visit=${encodeURIComponent(r.visit.id)}`;

/** The whole row is the link; a hidden verb at its start says what it does. A no-show has no link. */
const VERB: Partial<Record<QueueRow["visit"]["status"], string>> = {
  waiting: "Start consult: ",
  in_consultation: "Open consult: ",
  done: "Open the record: ",
};

function rowContent(r: QueueRow, now: boolean): (Node | null)[] {
  const v = r.visit;
  const verb = VERB[v.status];
  return [
    verb ? h("span", { class: "visually-hidden" }, verb) : null,
    h("span", { class: now ? "token live" : "token" }, h("small", {}, "TOKEN"), h("b", {}, v.tokenNo)),
    h(
      "span",
      { class: "qwho" },
      h("span", { class: "nm" }, r.patient.name),
      h("span", { class: "facts" }, rowFacts(r)),
    ),
    // The row's flags: an allergy, and a record the patient shares with this doctor now.
    h(
      "span",
      { class: "qflags" },
      r.patient.allergies.length
        ? h("span", { class: "chip danger" }, icon("alert"), `Allergy: ${r.patient.allergies.join(", ")}`)
        : null,
      r.sharedUntil
        ? h(
            "span",
            {
              class: "chip verified",
              title: `Shared with you until ${dateTimeText(r.sharedUntil, "en-IN")}`,
            },
            icon("share"),
            "Record shared",
          )
        : null,
    ),
    // Only the patient called last is in the chair; an earlier consult not yet confirmed is still open.
    // "Arrived 9:12 am" sits under the Waiting label; a screen reader hears the state as well.
    h(
      "span",
      { class: "wait" },
      v.status === "waiting" && v.arrivedAt ? h("span", { class: "visually-hidden" }, "Waiting. ") : null,
      v.status === "in_consultation" && !now ? "Consult open" : waitText(v, fmtTime),
    ),
  ];
}

/** What a row shows; when it changes, the row is drawn again (in place, so it can still glide). */
const signature = (r: QueueRow, now: boolean) =>
  JSON.stringify([
    now,
    r.visit.status,
    r.visit.tokenNo,
    r.visit.durationSeconds,
    r.visit.arrivedAt,
    r.patient,
    r.returning,
    r.sharedUntil ?? null,
  ]);

/** Puts `els` in `parent` in order, touching the DOM only when the order changed (a move would drop focus). */
function setChildren(parent: Element, els: Element[]): void {
  const same = parent.children.length === els.length && els.every((el, i) => parent.children[i] === el);
  if (!same) parent.replaceChildren(...els);
}

/** A new row rises into place. */
function arrive(el: Element): void {
  const ease = getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim() || "ease-out";
  el.animate(
    [
      { opacity: 0, transform: "translateY(12px) scale(0.97)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 420, easing: ease },
  );
}

export type QueueView = {
  /** Draws the queue; `animate` false (the N key) moves rows at once, without the glide. */
  render(cfg: AppConfig, q: QueueLayout, counts: { shown: number; total: number }, animate?: boolean): void;
  renderStats(cfg: AppConfig, q: QueueLayout, s: QueueStats): void;
  /** Says something to a screen reader, such as who was called in. */
  announce(text: string): void;
};

export function createQueueView(opts: { onCallNext: (animate: boolean) => void }): QueueView {
  const root = $("#queue");
  const nowList = $("#qnow");
  const waitList = $("#qwait");
  const seenGroup = $("#q-seen") as HTMLDetailsElement;
  const seenList = $("#q-seen-list");
  const earlierGroup = $("#q-earlier") as HTMLDetailsElement;
  const earlierList = $("#q-earlier-list");
  const callBtn = $("#call-next") as HTMLButtonElement;
  const addBtn = $("#add-btn");
  const rows = new Map<string, { el: HTMLLIElement; sig: string }>();
  let drawn = false;
  let earlierSig = "";
  let greetText = "";

  callBtn.prepend(icon("right"));
  callBtn.addEventListener("click", () => {
    if (callBtn.getAttribute("aria-disabled") !== "true") opts.onCallNext(true);
  });

  /** The row for a visit: the same element every time, drawn again only when what it shows changed. */
  function rowEl(r: QueueRow, now = false): HTMLLIElement {
    const sig = signature(r, now);
    let entry = rows.get(r.visit.id);
    if (!entry) {
      entry = { el: h("li", { "data-queue-row": "", "data-id": r.visit.id }), sig: "" };
      rows.set(r.visit.id, entry);
    }
    if (entry.sig !== sig) {
      entry.sig = sig;
      const parts = rowContent(r, now).filter((n) => n !== null);
      entry.el.replaceChildren(
        r.visit.status === "no_show"
          ? h("div", { class: "qrow off" }, ...parts)
          : h("a", { class: now ? "qrow now" : "qrow", href: consultHref(r) }, ...parts),
      );
    }
    return entry.el;
  }

  function earlierDays(list: QueueRow[]): HTMLElement[] {
    const days = new Map<string, QueueRow[]>();
    for (const r of list) days.set(r.visit.visitDate, [...(days.get(r.visit.visitDate) ?? []), r]);
    return [...days].map(([day, dayRows]) =>
      h(
        "section",
        { class: "qday", "aria-label": fmtDate(day) },
        h("h4", { class: "qlabel" }, fmtDate(day)),
        h(
          "ol",
          { class: "qlist" },
          dayRows.map((r) => rowEl(r)),
        ),
      ),
    );
  }

  /** The greeting and "Patients waiting: N. Next is token T.", whose words arrive one by one the first time. */
  function greet(cfg: AppConfig, q: QueueLayout): void {
    // Demo mode with no doctor picked: the header says "Not signed in", so the greeting names no one either.
    const text = greetLine(hourInIndia(), cfg);
    if (text !== greetText) {
      greetText = text;
      $("#greeting").replaceChildren(...words(text));
    }
    const n = String(q.waiting.length);
    const next = nextText(q);
    if (!drawn) {
      const count = h("b", { class: "qcount", id: "qcount", "aria-hidden": "true" });
      const dot = h("span", { class: "wd", "aria-hidden": "true" }, ".");
      dot.style.setProperty("--d", "400");
      const tail = h("span", { class: "wd", id: "qnext" }, next);
      tail.style.setProperty("--d", "420");
      $("#dline").replaceChildren(
        ...words("Patients waiting:", 4, 45),
        " ",
        h("span", { class: "visually-hidden", id: "qcount-sr" }, `${n}.`),
        count,
        dot,
        " ",
        tail,
      );
      if (reducedMotion()) rollNumber(count, n);
      else {
        rollNumber(count, n.replace(/\d/g, "0"));
        afterCover(() => window.setTimeout(() => rollNumber(count, $("#qcount-sr").dataset["n"] ?? n), 380));
      }
    } else {
      rollNumber($("#qcount"), n);
      const tail = $("#qnext");
      if (tail.textContent !== next) tail.textContent = next;
    }
    const sr = $("#qcount-sr");
    sr.dataset["n"] = n;
    sr.textContent = `${n}.`;
  }

  function render(
    cfg: AppConfig,
    q: QueueLayout,
    counts: { shown: number; total: number },
    animate = true,
  ): void {
    greet(cfg, q);

    const before = [...rows.values()].map((x) => x.el).filter((el) => el.isConnected);
    const focused = root.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const place = () => {
      const kept = new Set<string>();
      const take = (r: QueueRow, now = false) => (kept.add(r.visit.id), rowEl(r, now));
      setChildren(
        nowList,
        q.withYou.map((r, i) => take(r, i === 0)),
      );
      setChildren(
        waitList,
        q.waiting.map((r) => take(r)),
      );
      setChildren(
        seenList,
        q.seen.map((r) => take(r)),
      );
      const sig = JSON.stringify([q.earlier.map((r) => signature(r, false)), counts]);
      if (sig !== earlierSig) {
        earlierSig = sig;
        earlierList.replaceChildren(
          ...earlierDays(q.earlier),
          // A long-running shared demo lists only the latest visits.
          counts.total > counts.shown
            ? h("p", { class: "why" }, `Showing the latest ${counts.shown} of ${counts.total} visits.`)
            : "",
        );
      }
      for (const r of q.earlier) kept.add(r.visit.id);
      for (const id of [...rows.keys()]) if (!kept.has(id)) rows.delete(id);
    };
    // Rows glide to their new places (FLIP); a row that is new rises in. The first draw just appears.
    if (drawn && animate) flip(before, place);
    else place();
    if (drawn && animate && !reducedMotion()) {
      for (const el of [...nowList.children, ...waitList.children])
        if (!before.includes(el as HTMLLIElement)) arrive(el);
    }
    if (focused?.isConnected && !root.contains(document.activeElement))
      focused.focus({ preventScroll: true });

    $("#qnow-none").hidden = q.withYou.length > 0;
    $("#qnow-none").textContent = q.next ? "No one yet. Call the next patient." : "No one yet.";
    $("#qwait-none").hidden = q.waiting.length > 0;
    seenGroup.hidden = !q.seen.length;
    $("#q-seen-n").textContent = String(q.seen.length);
    earlierGroup.hidden = !q.earlier.length;
    $("#q-earlier-n").textContent = String(q.earlier.length);

    // "Call next" is the one main action; with no one waiting, adding a patient is.
    if (q.next) callBtn.removeAttribute("aria-disabled");
    else callBtn.setAttribute("aria-disabled", "true");
    callBtn.title = q.next ? `Token ${q.next.visit.tokenNo}, ${q.next.patient.name}` : "No one is waiting";
    callBtn.classList.toggle("primary", !!q.next);
    addBtn.classList.toggle("primary", !q.next);
    root.setAttribute("aria-busy", "false");
    drawn = true;
  }

  function renderStats(cfg: AppConfig, q: QueueLayout, s: QueueStats): void {
    $("#st-seen").textContent = String(q.seen.filter((r) => r.visit.status === "done").length);
    $("#st-waiting").textContent = String(q.waiting.length);
    $("#st-avg").textContent = s.avgConsultSec == null ? "None yet" : fmtDuration(s.avgConsultSec);
    $("#st-saved").textContent = `${s.minutesSavedToday} min`;
    $("#st-edits").textContent = s.aiEditRate == null ? "None yet" : `${Math.round(s.aiEditRate * 100)}%`;
    $("#st-where").textContent = cfg.clinic.name;
    // An estimate only from today's own average, never a made-up one.
    const clears = q.waiting.length && s.avgConsultSec != null;
    $("#st-clears-row").hidden = !clears;
    if (clears) {
      const finish = Date.now() + q.waiting.length * (s.avgConsultSec ?? 0) * 1000;
      $("#st-clears").textContent = fmtTime(new Date(finish).toISOString());
    }
  }

  function announce(text: string): void {
    $("#q-live").textContent = text;
  }

  // N calls the next patient in. A keyboard shortcut acts at once, without the glide.
  document.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== "n" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as Element | null;
    if (t?.closest("input, textarea, select, [contenteditable]")) return;
    if (document.querySelector("dialog[open], #header-menu:popover-open")) return;
    if (callBtn.getAttribute("aria-disabled") === "true") return;
    e.preventDefault();
    opts.onCallNext(false);
  });

  return { render, renderStats, announce };
}
