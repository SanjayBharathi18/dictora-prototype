import { api, ApiErr } from "../lib/api.ts";
import { $, h, icon, replace } from "../lib/dom.ts";
import { fmtTime } from "../lib/format.ts";
import { toast } from "../lib/toast.ts";
import { flip, holdButton } from "../lib/ui.ts";

type Task = {
  id: string;
  visitId: string;
  summary: string;
  status: string;
  doneBy: string | null;
  doneAt: string | null;
  createdAt: string;
  tokenNo: number;
  patientName: string;
  allergies: string[];
  ageYears: number | null;
  sex: string | null;
};

/** Who marks a task done from this board: the board is shared at the nurses' station. */
const BY = "Sister on duty";

/**
 * The nursing board (docs/product.md) in the queue's rows: today's orders from confirmed consults, to do and done.
 * An order is marked done by holding its button (it can't be undone), and its row glides down to Done.
 */
export function createBoard(): { load(): Promise<void> } {
  const board = $("#board");
  const todoList = $("#pending");
  const doneList = $("#done");
  const rows = new Map<string, { el: HTMLElement; sig: string }>();
  let drawn = false;

  function content(t: Task): Node[] {
    const sex = t.sex === "M" ? "man" : t.sex === "F" ? "woman" : null;
    const who = [t.ageYears == null ? null : String(t.ageYears), sex].filter(Boolean).join(", ");
    const done = t.status === "done";
    return [
      h("span", { class: "token" }, h("small", {}, "TOKEN"), h("b", {}, t.tokenNo)),
      h(
        "span",
        { class: "qwho" },
        h("span", { class: "nm" }, t.summary),
        h(
          "span",
          { class: "facts" },
          `${t.patientName}${who ? `, ${who}` : ""}. Ordered ${fmtTime(t.createdAt)}.`,
        ),
      ),
      t.allergies.length
        ? h("span", { class: "chip danger" }, icon("alert"), `Allergy: ${t.allergies.join(", ")}`)
        : h("span", { "aria-hidden": "true" }),
      done
        ? h(
            "span",
            { class: "wait done" },
            icon("checkCircle", { fill: true }),
            `Done by ${t.doneBy ?? "nurse"}${t.doneAt ? `, ${fmtTime(t.doneAt)}` : ""}`,
          )
        : holdButton({
            label: "Hold to mark done",
            doneLabel: "Done",
            icon: "check",
            onConfirm: () => void markDone(t),
          }),
    ];
  }

  async function markDone(t: Task): Promise<void> {
    try {
      await api("POST", `/nursing/${encodeURIComponent(t.id)}/done`, { by: BY });
    } catch (err) {
      toast(err instanceof ApiErr ? `${err.message} ${err.hint}`.trim() : "Couldn't mark it done.", {
        tone: "danger",
      });
      return;
    }
    toast(`Done: ${t.summary}. Token ${t.tokenNo}, ${t.patientName}.`);
    await load();
  }

  function rowEl(t: Task): HTMLElement {
    const sig = JSON.stringify(t);
    let entry = rows.get(t.id);
    if (!entry) {
      entry = { el: h("li", { "data-id": t.id }), sig: "" };
      rows.set(t.id, entry);
    }
    if (entry.sig !== sig) {
      entry.sig = sig;
      entry.el.replaceChildren(
        h("div", { class: t.status === "done" ? "qrow task done" : "qrow task" }, ...content(t)),
      );
    }
    return entry.el;
  }

  /** Puts the rows in the list in order, touching the DOM only when something changed. */
  function fill(list: HTMLElement, tasks: Task[], none: string): void {
    const els = tasks.map(rowEl);
    if (!els.length) {
      if (!list.querySelector(":scope > .qnone")) replace(list, h("li", { class: "qnone" }, none));
      return;
    }
    const same = list.children.length === els.length && els.every((el, i) => list.children[i] === el);
    if (!same) list.replaceChildren(...els);
  }

  async function load(): Promise<void> {
    const { tasks } = await api<{ tasks: Task[] }>("GET", "/nursing");
    const pending = tasks.filter((t) => t.status === "pending");
    const done = tasks
      .filter((t) => t.status === "done")
      .sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? "")); // the latest done on top
    const before = [...rows.values()].map((c) => c.el).filter((el) => el.isConnected);
    const place = () => {
      fill(todoList, pending, "No orders to do.");
      fill(doneList, done, "Nothing done yet today.");
      const ids = new Set(tasks.map((t) => t.id));
      for (const id of [...rows.keys()]) if (!ids.has(id)) rows.delete(id);
    };
    // A row that changes list glides there (FLIP); the first draw just appears.
    if (drawn) flip(before, place);
    else place();
    drawn = true;
    $("#pending-count").textContent = String(pending.length);
    $("#done-count").textContent = String(done.length);
    replace(
      $("#n-line"),
      pending.length
        ? ["Orders from today's confirmed consults. To do: ", h("b", {}, pending.length), "."]
        : done.length
          ? "Every order is done. New ones come from confirmed consults."
          : "No orders yet today. They come from confirmed consults.",
    );
    board.setAttribute("aria-busy", "false");
  }

  return { load };
}
