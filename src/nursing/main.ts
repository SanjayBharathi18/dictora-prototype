import "../styles/boards.css";
import { initShell } from "../lib/shell.ts";
import { api } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { autoRefresh } from "../lib/refresh.ts";
import { $, h, icon, replace } from "../lib/dom.ts";
import { fmtTime, sexLabel } from "../lib/format.ts";

await boot(() => initShell("nursing"));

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

async function load(): Promise<void> {
  const { tasks } = await api<{ tasks: Task[] }>("GET", "/nursing");
  const pending = tasks.filter((t) => t.status === "pending");
  const done = tasks.filter((t) => t.status === "done");
  replace(
    $("#pending"),
    pending.length ? pending.map(card) : h("p", { class: "empty" }, "No pending orders."),
  );
  replace($("#done"), done.length ? done.map(card) : h("p", { class: "empty" }, "Nothing done yet today."));
}

function card(t: Task): HTMLElement {
  return h(
    "article",
    { class: `board-card ${t.status === "done" ? "done" : ""}` },
    h(
      "header",
      {},
      h("span", { class: "token" }, t.tokenNo),
      h(
        "div",
        {},
        h("strong", {}, t.patientName),
        h(
          "div",
          { class: "muted small" },
          `${t.ageYears ?? "—"} y · ${sexLabel(t.sex)} · ordered ${fmtTime(t.createdAt)}`,
        ),
      ),
    ),
    t.allergies.length
      ? h("span", { class: "chip danger" }, `Allergies: ${t.allergies.join(", ").toUpperCase()}`)
      : null,
    h("p", { class: "task" }, icon("syringe"), " ", t.summary),
    t.status === "done"
      ? h(
          "span",
          { class: "chip verified" },
          icon("check"),
          `Done by ${t.doneBy ?? "nurse"} · ${t.doneAt ? fmtTime(t.doneAt) : ""}`,
        )
      : h(
          "button",
          {
            class: "btn primary lg",
            type: "button",
            onclick: async () => {
              await api("POST", `/nursing/${t.id}/done`, { by: "Sister on duty" });
              await load();
            },
          },
          icon("check"),
          "Done",
        ),
  );
}

await boot(load);
autoRefresh(load);
