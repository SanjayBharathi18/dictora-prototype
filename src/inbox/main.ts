import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/record.css";
import { initShell } from "../lib/shell.ts";
import { boot } from "../lib/boot.ts";
import { $ } from "../lib/dom.ts";
import { renderInbox } from "./inbox-view.ts";

// The doctor inbox: patients' forwarded questions and emergency alerts, answered in English.
const cfg = await boot(() => initShell("inbox"));
await boot(() => renderInbox($("#main"), cfg));
