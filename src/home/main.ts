import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/doctor.css";
import { initShell } from "../lib/shell.ts";
import { api, ApiErr } from "../lib/api.ts";
import { boot } from "../lib/boot.ts";
import { $ } from "../lib/dom.ts";
import { autoRefresh } from "../lib/refresh.ts";
import { toast } from "../lib/toast.ts";
import type { QueueRow, QueueStats } from "../../shared/schemas/api.ts";
import { createAddPatient } from "./add-patient.ts";
import { layoutQueue, suggestToken } from "./queue-model.ts";
import { createQueueView } from "./queue-view.ts";

/** The doctor's queue, `/doctor/` (docs/product.md): who is with the doctor, who waits, Call next, Add a patient. */
const cfg = await boot(() => initShell("queue"));

let rows: QueueRow[] = [];
let today = "";
let stats: QueueStats | null = null;
let total = 0;
/** The server's next free token at the signed-in doctor's hospital. */
let nextToken: number | null = null;
let calling = false;

const view = createQueueView({ onCallNext: (animate) => void callNext(animate) });

createAddPatient({
  cfg,
  trigger: $("#add-btn"),
  suggestToken: () => suggestToken(rows, today, cfg.signedInDoctor ? nextToken : null),
  onAdded: () => load({ quiet: true }), // the dialog has said who joined
});

function draw(animate = true): void {
  const q = layoutQueue(rows, today);
  // A long-running shared demo lists only the latest visits; `total` says how many there are.
  view.render(cfg, q, { shown: rows.length, total }, animate);
  if (stats) view.renderStats(cfg, q, stats);
}

async function load(opts: { quiet?: boolean } = {}): Promise<void> {
  const q = await api<{
    date: string;
    visits: QueueRow[];
    total?: number;
    stats: QueueStats;
    nextToken?: number;
  }>("GET", "/queue");
  if (calling) return; // a call in flight redraws when it lands
  // A patient added at another desk walks in on the next refresh: say who, as the dialog does.
  if (today && !opts.quiet) {
    const known = new Set(rows.map((r) => r.visit.id));
    for (const r of q.visits)
      if (!known.has(r.visit.id) && r.visit.visitDate === q.date && r.visit.status === "waiting")
        toast(`Token ${r.visit.tokenNo}, ${r.patient.name}, joined the queue.`);
  }
  rows = q.visits;
  today = q.date;
  stats = q.stats;
  total = q.total ?? rows.length;
  nextToken = q.nextToken ?? null;
  draw();
}

/** Call next: the first patient waiting glides up to "With you" at once; the server is told behind it. */
async function callNext(animate: boolean): Promise<void> {
  const next = layoutQueue(rows, today).next;
  if (!next || calling) return;
  calling = true;
  const v = next.visit;
  const was = { status: v.status, startedAt: v.startedAt };
  v.status = "in_consultation";
  v.startedAt = new Date().toISOString();
  draw(animate);
  navigator.vibrate?.(8);
  view.announce(`Token ${v.tokenNo}, ${next.patient.name}, is with you.`);
  try {
    await api("POST", `/visits/${encodeURIComponent(v.id)}/start`);
  } catch (err) {
    Object.assign(v, was);
    draw();
    toast(err instanceof ApiErr ? `${err.message} ${err.hint}`.trim() : "Couldn't call the next patient.", {
      tone: "danger",
    });
  } finally {
    calling = false;
  }
  await load().catch(() => {});
}

await boot(() => load());
autoRefresh(() => load());
// Back from a consult, the browser may restore this page as it was: bring it up to date, and the rows glide.
window.addEventListener("pageshow", (e) => {
  if (e.persisted) void load();
});
