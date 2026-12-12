import "../styles/boards.css";
import { initShell } from "../lib/shell.ts";
import { boot } from "../lib/boot.ts";
import { $ } from "../lib/dom.ts";
import { renderInbox } from "./inbox-view.ts";

// The doctor inbox (CH-12): patients' forwarded questions and emergency alerts, answered in English.
const cfg = await boot(() => initShell("inbox"));
await boot(() => renderInbox($("#main"), cfg));
